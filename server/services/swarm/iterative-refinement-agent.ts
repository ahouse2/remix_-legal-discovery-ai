import db from '../db.js';
import { getSession } from '../neo4j.js';
import { refineGraph, AnalysisResult } from '../llm.js';
import { Ollama } from 'ollama';
import { GoogleGenAI } from '@google/genai';

let active = false;
const LOOP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

// Agent Tools
const TOOLS = {
  get_disconnected_entities: async (limit: number = 10) => {
    const session = getSession();
    try {
      const result = await session.run(`
        MATCH (n:Entity {ownerId: 'local-user'})
        WHERE COUNT { (n)--() } = 0
        RETURN n.name as name, n.type as type, n.description as description, n.id as id, n.fileId as fileId
        LIMIT $limit
      `, { limit: neo4j.int(limit) });
      return result.records.map(r => ({
        name: r.get('name'),
        type: r.get('type'),
        description: r.get('description'),
        id: r.get('id'),
        fileId: r.get('fileId')
      }));
    } finally {
      await session.close();
    }
  },
  
  get_sparse_entities: async (limit: number = 10) => {
    const session = getSession();
    try {
      const result = await session.run(`
        MATCH (n:Entity {ownerId: 'local-user'})
        WHERE n.properties IS NULL OR n.properties = '{}'
        RETURN n.name as name, n.type as type, n.description as description, n.id as id, n.fileId as fileId
        LIMIT $limit
      `, { limit: neo4j.int(limit) });
      return result.records.map(r => ({
        name: r.get('name'),
        type: r.get('type'),
        description: r.get('description'),
        id: r.get('id'),
        fileId: r.get('fileId')
      }));
    } finally {
      await session.close();
    }
  },

  read_file_content: (fileId: string) => {
    const file = db.prepare('SELECT originalContent, mimeType, name FROM files WHERE id = ?').get(fileId) as any;
    if (!file || !file.originalContent) return null;
    return {
      content: file.originalContent.toString('utf-8'), // Assuming text for now, binary handling is in llm.ts
      mimeType: file.mimeType,
      name: file.name
    };
  }
};

import neo4j from 'neo4j-driver';

export function startIterativeRefinementLoop() {
  if (active) return;
  active = true;
  console.log('[Refinement Agent] Waking up...');
  loop();
}

export function stopIterativeRefinementLoop() {
  active = false;
  console.log('[Refinement Agent] Going to sleep.');
}

async function loop() {
  while (active) {
    try {
      await runAgentCycle();
    } catch (error) {
      console.error('[Refinement Agent] Cycle failed:', error);
    }
    await new Promise(resolve => setTimeout(resolve, LOOP_INTERVAL_MS));
  }
}

// The "Brain" of the agent
async function runAgentCycle() {
  console.log('[Refinement Agent] Observing system state and planning next actions...');
  
  // 1. Observe (Inputs for the Brain)
  const quality = await analyzeGraphQuality('local-user');
  const disconnected = await TOOLS.get_disconnected_entities(10);
  const sparse = await TOOLS.get_sparse_entities(10);
  
  // 2. Decide & Act (Fully LLM-Driven)
  // We combine all issues into a "Graph State Report" and ask the agent to prioritize and execute
  const stateReport = {
    qualityScore: quality.score,
    issues: [
      ...disconnected.map(e => ({ id: e.id, name: e.name, type: e.type, issue: 'disconnected', fileId: e.fileId })),
      ...sparse.map(e => ({ id: e.id, name: e.name, type: e.type, issue: 'sparse', fileId: e.fileId }))
    ]
  };

  if (stateReport.issues.length === 0) {
    console.log('[Refinement Agent] No issues found. Hibernating.');
    return;
  }

  console.log(`[Refinement Agent] Analyzing ${stateReport.issues.length} potential refinement targets...`);

  // Instead of hardcoded loops, we use the LLM to process the batch
  // For each issue, the agent decides: "Refine Graph" or "Re-read Source"
  for (const target of stateReport.issues) {
    if (target.issue === 'sparse' && target.fileId) {
      // PROACTIVE: Re-read source content to enrich
      await enrichEntityFromSource(target);
    } else {
      // CONTEXTUAL: Link or Resolve
      await executeRefinementSweep([target], 'local-user');
    }
  }
}

// Re-implemented to be exported and used by graph.ts
export async function identifyRefinementOpportunities(ownerId: string) {
  const disconnected = await TOOLS.get_disconnected_entities();
  const sparse = await TOOLS.get_sparse_entities();
  return [...disconnected, ...sparse];
}

// Re-implemented to be exported
export async function executeRefinementSweep(opportunities: any[], ownerId: string) {
  if (opportunities.length === 0) return { refined: false };

  console.log(`[Refinement Agent] Executing sweep on ${opportunities.length} targets...`);
  
  // Use the LLM tool (refineGraph) to process these entities
  const result = await refineGraph(opportunities, []);
  await applyRefinement(result);

  return { 
    refined: true, 
    details: result 
  };
}

/**
 * PROACTIVE TOOL: Re-reads the original file content to find missing intelligence
 */
async function enrichEntityFromSource(target: any) {
  console.log(`[Refinement Agent] TOOL: Re-reading source for "${target.name}" from file ${target.fileId}...`);
  
  const fileData = TOOLS.read_file_content(target.fileId);
  if (!fileData) {
    console.log(`[Refinement Agent] Source file ${target.fileId} not available for enrichment.`);
    return;
  }

  const { analyzeDocument } = await import('../llm.js');
  
  // Create a targeted "Re-read" buffer using just the relevant snippet if possible
  // or the whole buffer for analysis. We'll use the buffer directly.
  const fileRecord = db.prepare('SELECT originalContent FROM files WHERE id = ?').get(target.fileId) as any;
  const buffer = Buffer.from(fileRecord.originalContent);

  // Use a specialized "Enrichment" config or just re-analyze with the new high-fidelity prompts
  // The supercharged prompt in llm.ts will naturally find more if we focus it
  console.log(`[Refinement Agent] Executing Deep Dive extraction for ${target.name}...`);
  
  try {
    const result = await analyzeDocument(buffer, fileData.mimeType, fileData.name);
    
    // Merge this new intelligence back into the graph
    // (applyRefinement already handles this if we map the results correctly)
    await applyRefinement({
      entitiesToUpdate: result.entities.filter(e => e.name === target.name || e.name.includes(target.name)),
      newRelationships: result.relationships
    });
    
    console.log(`[Refinement Agent] Successfully enriched "${target.name}" with new source intelligence.`);
  } catch (err: any) {
    console.error(`[Refinement Agent] Enrichment failed for ${target.name}:`, err.message);
  }
}

export async function analyzeGraphQuality(ownerId: string) {
  const session = getSession();
  try {
    const result = await session.run(`
      MATCH (n:Entity {ownerId: $ownerId})
      OPTIONAL MATCH (n)-[r]-(m)
      WITH count(n) as nodeCount, count(r) as relCount
      MATCH (c:Entity {ownerId: $ownerId})
      WHERE COUNT { (c)--() } > 0
      RETURN nodeCount, relCount, count(c) as connectedCount
    `, { ownerId });
    
    const nodeCount = result.records[0].get('nodeCount').toNumber();
    const relCount = result.records[0].get('relCount').toNumber();
    const connectedCount = result.records[0].get('connectedCount').toNumber();
    
    // Heuristic as a signal, not the whole brain
    let score = 0;
    if (nodeCount > 0) {
      const density = relCount / nodeCount;
      const connectivity = connectedCount / nodeCount;
      score = Math.min(100, Math.round((density * 20) + (connectivity * 80)));
    }
    
    return { score, nodeCount, relCount, connectedCount };
  } finally {
    await session.close();
  }
}

async function applyRefinement(refinement: any) {
  const session = getSession();
  try {
    // Update entities
    for (const entity of refinement.entitiesToUpdate || []) {
      await session.run(`
        MATCH (n:Entity {id: $id})
        SET n.name = $name, n.type = $type, n.description = $description, n.properties = $properties
      `, {
        id: entity.id,
        name: entity.name,
        type: entity.type,
        description: entity.description || '',
        properties: JSON.stringify(entity.properties || {})
      });
    }
    // Delete entities
    for (const id of refinement.entitiesToDelete || []) {
      await session.run(`MATCH (n:Entity {id: $id}) DETACH DELETE n`, { id });
    }
    // New Relationships
    for (const rel of refinement.newRelationships || []) {
      const relType = (rel.type || 'RELATED_TO').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      await session.run(`
        MATCH (a:Entity {name: $source})
        MATCH (b:Entity {name: $target})
        MERGE (a)-[r:${relType}]->(b)
        SET r.description = $description
      `, {
        source: rel.source,
        target: rel.target,
        description: rel.description || 'Inferred by AI'
      });
    }
  } finally {
    await session.close();
  }
}
