import express from 'express';
import db from '../services/db.js';
import { refineGraph } from '../services/llm.js';
import { getSession } from '../services/neo4j.js';
import { 
  getConvergenceStatus, 
  triggerManualSweep,
  startConvergenceEngine 
} from '../services/convergence/convergence-controller.js';

const router = express.Router();

// POST /api/graph/refine
// Refines graph using either legacy SQLite approach (with caseId) or new iterative refinement (without caseId)
router.post('/refine', async (req: any, res) => {
  const { caseId, useIterative = false } = req.body;
  
  try {
    // If useIterative flag is set OR no caseId provided, use new iterative refinement
    if (useIterative || !caseId) {
      const { identifyRefinementOpportunities, executeRefinementSweep } = 
        await import('../services/swarm/iterative-refinement-agent.js');
      
      const opportunities = await identifyRefinementOpportunities('local-user');
      const result = await executeRefinementSweep(opportunities, 'local-user');
      
      return res.json({
        success: true,
        method: 'iterative_refinement',
        refined: result.refined,
        newRelationships: result.newRelationships,
        opportunitiesFound: opportunities.length
      });
    }
    
    // Otherwise use legacy SQLite-based refinement
    const result = await performGraphRefinement('local-user', caseId);
    res.json({ 
      success: true, 
      method: 'sqlite_refinement',
      result 
    });
  } catch (error: any) {
    console.error('Error refining graph:', error);
    res.status(500).json({ error: error.message || 'Failed to refine graph' });
  }
});

// Helper function to perform the actual refinement logic
async function performGraphRefinement(uid: string, caseId: string) {
  // 1. Fetch user's LLM config
  const stmtSettings = db.prepare('SELECT * FROM settings WHERE uid = ?');
  const settings = stmtSettings.get(uid) as any;

  // 2. Fetch all entities for the case
  const stmtEntities = db.prepare(`
    SELECT id, name, type, description, properties, fileId 
    FROM entities 
    WHERE ownerId = ? AND caseId = ?
  `);
  const entities = stmtEntities.all(uid, caseId);

  // 3. Fetch all relationships for the case
  const stmtRels = db.prepare(`
    SELECT id, sourceEntity, targetEntity, type, description, fileId 
    FROM relationships 
    WHERE ownerId = ? AND caseId = ?
  `);
  const relationships = stmtRels.all(uid, caseId);

  if (entities.length === 0) {
    return { message: 'No entities to refine' };
  }

  // 4. Call LLM to refine
  const refinementResult = await refineGraph(entities, relationships, settings);

  // 5. Apply updates to SQLite
  const updateEntityStmt = db.prepare(`
    UPDATE entities 
    SET name = ?, type = ?, description = ?, properties = ?
    WHERE id = ? AND ownerId = ? AND caseId = ?
  `);
  
  const deleteEntityStmt = db.prepare(`
    DELETE FROM entities WHERE id = ? AND ownerId = ? AND caseId = ?
  `);

  const insertRelStmt = db.prepare(`
    INSERT INTO relationships (sourceEntity, targetEntity, type, description, fileId, ownerId, caseId)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const deleteRelStmt = db.prepare(`
    DELETE FROM relationships WHERE id = ? AND ownerId = ? AND caseId = ?
  `);

  // Use a transaction for SQLite updates
  const applyUpdates = db.transaction(() => {
    // Update entities
    if (refinementResult.entitiesToUpdate) {
      for (const e of refinementResult.entitiesToUpdate) {
        updateEntityStmt.run(
          e.name, 
          e.type, 
          e.description || null, 
          e.properties ? JSON.stringify(e.properties) : null, 
          e.id, 
          uid, 
          caseId
        );
      }
    }

    // Delete entities
    if (refinementResult.entitiesToDelete) {
      for (const id of refinementResult.entitiesToDelete) {
        deleteEntityStmt.run(id, uid, caseId);
      }
    }

    // Delete relationships
    if (refinementResult.relationshipsToDelete) {
      for (const id of refinementResult.relationshipsToDelete) {
        deleteRelStmt.run(id, uid, caseId);
      }
    }

    // Insert new relationships
    if (refinementResult.newRelationships) {
      for (const r of refinementResult.newRelationships) {
        insertRelStmt.run(
          r.source, 
          r.target, 
          r.type, 
          r.description || null, 
          'REFINED_BY_AI', 
          uid, 
          caseId
        );
      }
    }
  });

  applyUpdates();

  // 6. Apply updates to Neo4j if available
  try {
    const session = getSession();
    if (session) {
      // A. Update Entities
      if (refinementResult.entitiesToUpdate) {
        for (const e of refinementResult.entitiesToUpdate) {
          await session.run(
            `MATCH (n:Entity {name: $oldName, ownerId: $uid})
             SET n.name = $newName, n.type = $type, n.description = $description`,
            {
              oldName: e.name, 
              newName: e.name,
              type: e.type,
              description: e.description || '',
              uid: uid
            }
          );
        }
      }

      // B. Delete Entities
      if (refinementResult.entitiesToDelete) {
        for (const id of refinementResult.entitiesToDelete) {
           const entityToDelete = entities.find((ent: any) => ent.id === id);
           if (entityToDelete) {
             await session.run(
               `MATCH (n:Entity {name: $name, ownerId: $uid}) DETACH DELETE n`,
               { name: entityToDelete.name, uid: uid }
             );
           }
        }
      }

      // C. Insert New Relationships
      if (refinementResult.newRelationships) {
        for (const r of refinementResult.newRelationships) {
          await session.run(
            `MERGE (src:Entity {name: $source, ownerId: $uid})
             MERGE (tgt:Entity {name: $target, ownerId: $uid})
             MERGE (src)-[rel:${r.type.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase()}]->(tgt)
             SET rel.description = $description`,
            {
              source: r.source,
              target: r.target,
              description: r.description || '',
              uid: uid
            }
          );
        }
      }
      
      await session.close();
    }
  } catch (e) {
    console.warn('Neo4j not configured or failed to sync:', e);
  }

  return refinementResult;
}

// Background refinement state
const activeRefinements = new Map<string, NodeJS.Timeout>();

// POST /api/graph/refine/continuous/start
router.post('/refine/continuous/start', async (req: any, res) => {
  const { caseId } = req.body;
  if (!caseId) {
    return res.status(400).json({ error: 'caseId is required' });
  }

  const key = `${'local-user'}-${caseId}`;
  if (activeRefinements.has(key)) {
    return res.json({ message: 'Continuous refinement is already running for this case.' });
  }

  // Run immediately once
  try {
    await performGraphRefinement('local-user', caseId);
  } catch (e) {
    console.error("Initial continuous refinement failed:", e);
  }

  // Then set interval (e.g., every 5 minutes for demo purposes, normally would be longer)
  const interval = setInterval(async () => {
    console.log(`Running continuous graph refinement for case ${caseId}...`);
    try {
      await performGraphRefinement('local-user', caseId);
    } catch (e) {
      console.error(`Continuous refinement error for case ${caseId}:`, e);
    }
  }, 5 * 60 * 1000);

  activeRefinements.set(key, interval);

  res.json({ success: true, message: 'Continuous refinement started.' });
});

// POST /api/graph/refine/continuous/stop
router.post('/refine/continuous/stop', async (req: any, res) => {
  const { caseId } = req.body;
  if (!caseId) {
    return res.status(400).json({ error: 'caseId is required' });
  }

  const key = `${'local-user'}-${caseId}`;
  const interval = activeRefinements.get(key);
  
  if (interval) {
    clearInterval(interval);
    activeRefinements.delete(key);
    res.json({ success: true, message: 'Continuous refinement stopped.' });
  } else {
    res.json({ message: 'Continuous refinement was not running.' });
  }
});

// GET /api/graph/refine/continuous/status
router.get('/refine/continuous/status', async (req: any, res) => {
  const { caseId } = req.query;
  if (!caseId) {
    return res.status(400).json({ error: 'caseId is required' });
  }

  const key = `${'local-user'}-${caseId}`;
  const isRunning = activeRefinements.has(key);
  
  res.json({ isRunning });
});

// GET /api/graph/convergence/status
// Returns current convergence engine status
router.get('/convergence/status', async (req: any, res) => {
  try {
    const status = await getConvergenceStatus();
    res.json(status);
  } catch (error: any) {
    console.error('Error fetching convergence status:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch convergence status' });
  }
});

// GET /api/graph/refinement/history
// Get refinement history with optional pagination
router.get('/refinement/history', async (req: any, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const offset = parseInt(req.query.offset as string) || 0;
    
    const stmt = db.prepare(`
      SELECT * FROM refinement_log
      ORDER BY timestamp DESC
      LIMIT ? OFFSET ?
    `);
    
    const history = stmt.all(limit, offset).map((row: any) => ({
      ...row,
      metadata: row.metadata ? JSON.parse(row.metadata) : {}
    }));
    
    const countStmt = db.prepare('SELECT COUNT(*) as count FROM refinement_log');
    const total = countStmt.get() as any;
    
    res.json({
      success: true,
      history,
      total: total.count,
      limit,
      offset
    });
  } catch (error: any) {
    console.error('Error fetching refinement history:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch refinement history' });
  }
});

// POST /api/graph/convergence/sweep
// Triggers a manual convergence sweep
router.post('/convergence/sweep', async (req: any, res) => {
  const { caseId } = req.body;
  
  try {
    const report = await triggerManualSweep(caseId);
    res.json({ success: true, report });
  } catch (error: any) {
    console.error('Error running convergence sweep:', error);
    res.status(500).json({ error: error.message || 'Failed to run convergence sweep' });
  }
});

export default router;
