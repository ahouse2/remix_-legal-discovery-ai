/**
 * Inference Agent - Discovers implicit relationships in the knowledge graph
 * Analyzes entity co-occurrence, temporal patterns, and contextual connections
 */

import { getSession } from '../neo4j.js';
import db, { swarmDB } from '../db.js';

export interface InferredRelationship {
  source: string;
  target: string;
  type: string;
  confidence: number;
  evidence: {
    commonFiles: number;
    commonEvents: number;
    sharedConnections: number;
  };
  description: string;
}

async function findCoOccurrencePatterns(ownerId: string, caseId?: string): Promise<InferredRelationship[]> {
  const session = getSession();
  
  try {
    const caseFilter = caseId ? `AND f.caseId = '${caseId}'` : '';
    
    // Find entities that appear together in multiple documents
    const result = await session.run(`
      MATCH (e1:Entity {ownerId: $ownerId}) ${caseFilter}
      MATCH (e2:Entity {ownerId: $ownerId}) ${caseFilter}
      WHERE e1.id < e2.id AND e1 <> e2
      
      // Find common files
      MATCH (e1)<-[:MENTIONS]-(f:EvidenceFile)-[:MENTIONS]->(e2)
      
      WITH e1, e2, count(DISTINCT f) as commonFiles
      WHERE commonFiles >= 2
      
      // Check if relationship already exists
      OPTIONAL MATCH (e1)-[r]-(e2)
      
      WITH e1, e2, commonFiles, r
      WHERE r IS NULL  // Only infer if no direct relationship exists
      
      WITH e1, e2, commonFiles
      RETURN {
        source: e1.name,
        target: e2.name,
        type: 'ASSOCIATED_WITH',
        confidence: CASE WHEN 0.5 + (commonFiles * 0.1) > 0.9 THEN 0.9 ELSE 0.5 + (commonFiles * 0.1) END,
        evidence: {
          commonFiles: commonFiles,
          commonEvents: 0,
          sharedConnections: 0
        },
        description: 'Frequently mentioned together in ' + commonFiles + ' documents'
      } as inference
      ORDER BY commonFiles DESC
      LIMIT 50
    `, { ownerId, caseId: caseId || null });

    const inferences: InferredRelationship[] = [];
    
    for (const record of result.records) {
      const inference = record.get('inference');
      if (inference) {
        inferences.push(inference);
      }
    }

    return inferences;
  } catch (error) {
    console.error('[Inference] Error finding co-occurrence patterns:', error);
    return [];
  } finally {
    await session.close();
  }
}

async function findEventBasedConnections(ownerId: string, caseId?: string): Promise<InferredRelationship[]> {
  const session = getSession();
  
  try {
    const caseFilter = caseId ? `AND f.caseId = '${caseId}'` : '';
    
    // Find entities involved in the same events
    const result = await session.run(`
      MATCH (e:Entity {ownerId: $ownerId}) ${caseFilter}
      MATCH (ev:Event {ownerId: $ownerId}) ${caseFilter}
      
      // Entities connected to the same event
      MATCH (e)-[:INVOLVED_IN|PARTICIPATED_IN]-(ev)
      
      WITH e, ev
      
      // Find other entities in same event
      MATCH (ev)-[:INVOLVED_IN|PARTICIPATED_IN]-(e2:Entity {ownerId: $ownerId})
      WHERE e.id < e2.id AND e <> e2
      
      // Check if relationship exists
      OPTIONAL MATCH (e)-[r]-(e2)
      
      WITH e, e2, count(DISTINCT ev) as commonEvents, r
      WHERE r IS NULL AND commonEvents >= 1
      
      WITH e, e2, commonEvents
      RETURN {
        source: e.name,
        target: e2.name,
        type: 'CONNECTED_VIA_EVENT',
        confidence: CASE WHEN 0.6 + (commonEvents * 0.1) > 0.85 THEN 0.85 ELSE 0.6 + (commonEvents * 0.1) END,
        evidence: {
          commonFiles: 0,
          commonEvents: commonEvents,
          sharedConnections: 0
        },
        description: 'Both involved in ' + commonEvents + ' common event(s)'
      } as inference
      ORDER BY commonEvents DESC
      LIMIT 30
    `, { ownerId, caseId: caseId || null });

    const inferences: InferredRelationship[] = [];
    
    for (const record of result.records) {
      const inference = record.get('inference');
      if (inference) {
        inferences.push(inference);
      }
    }

    return inferences;
  } catch (error) {
    console.error('[Inference] Error finding event-based connections:', error);
    return [];
  } finally {
    await session.close();
  }
}

async function findSharedConnectionPatterns(ownerId: string, caseId?: string): Promise<InferredRelationship[]> {
  const session = getSession();
  
  try {
    const caseFilter = caseId ? `AND f.caseId = '${caseId}'` : '';
    
    // Find entities that share connections to the same third-party entities
    const result = await session.run(`
      MATCH (e1:Entity {ownerId: $ownerId}) ${caseFilter}
      MATCH (e2:Entity {ownerId: $ownerId}) ${caseFilter}
      WHERE e1.id < e2.id AND e1 <> e2
      
      // Find common connections
      MATCH (e1)-[:RELATED_TO|CONNECTED_TO|ASSOCIATED_WITH]-(common:Entity {ownerId: $ownerId})
      MATCH (e2)-[:RELATED_TO|CONNECTED_TO|ASSOCIATED_WITH]-(common)
      
      WITH e1, e2, count(DISTINCT common) as sharedConnections
      WHERE sharedConnections >= 2
      
      // Check if direct relationship exists
      OPTIONAL MATCH (e1)-[r]-(e2)
      
      WITH e1, e2, sharedConnections, r
      WHERE r IS NULL
      
      WITH e1, e2, sharedConnections
      RETURN {
        source: e1.name,
        target: e2.name,
        type: 'INDIRECTLY_CONNECTED',
        confidence: CASE WHEN 0.5 + (sharedConnections * 0.1) > 0.8 THEN 0.8 ELSE 0.5 + (sharedConnections * 0.1) END,
        evidence: {
          commonFiles: 0,
          commonEvents: 0,
          sharedConnections: sharedConnections
        },
        description: 'Share ' + sharedConnections + ' common connections'
      } as inference
      ORDER BY sharedConnections DESC
      LIMIT 30
    `, { ownerId, caseId: caseId || null });

    const inferences: InferredRelationship[] = [];
    
    for (const record of result.records) {
      const inference = record.get('inference');
      if (inference) {
        inferences.push(inference);
      }
    }

    return inferences;
  } catch (error) {
    console.error('[Inference] Error finding shared connection patterns:', error);
    return [];
  } finally {
    await session.close();
  }
}

async function createInferredRelationship(inference: InferredRelationship, ownerId: string, caseId?: string): Promise<boolean> {
  const session = getSession();
  
  try {
    await session.run(`
      MATCH (source:Entity {name: $sourceName, ownerId: $ownerId})
      MATCH (target:Entity {name: $targetName, ownerId: $ownerId})
      
      MERGE (source)-[r:INFERRRED_RELATIONSHIP]->(target)
      SET r.type = $relType,
          r.confidence = $confidence,
          r.description = $description,
          r.evidence = $evidence,
          r.inferredAt = datetime(),
          r.ownerId = $ownerId,
          r.caseId = $caseId
          
      RETURN r
    `, {
      sourceName: inference.source,
      targetName: inference.target,
      relType: inference.type,
      confidence: inference.confidence,
      description: inference.description,
      evidence: JSON.stringify(inference.evidence),
      ownerId,
      caseId: caseId || null
    });

    // Also save to SQLite
    db.prepare(`
      INSERT INTO relationships (sourceEntity, targetEntity, type, description, fileId, ownerId, caseId)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      inference.source,
      inference.target,
      `INFERRED:${inference.type}`,
      `${inference.description} (Confidence: ${(inference.confidence * 100).toFixed(0)}%)`,
      'inference-engine',
      ownerId,
      caseId || null
    );

    return true;
  } catch (error: any) {
    console.error('[Inference] Error creating relationship:', error);
    return false;
  } finally {
    await session.close();
  }
}

export async function runRelationshipInference(
  ownerId: string = 'local-user',
  caseId?: string,
  options: { autoCreate?: boolean; minConfidence?: number } = {}
): Promise<{
  inferencesFound: number;
  relationshipsCreated: number;
  byType: Record<string, number>;
}> {
  const { autoCreate = true, minConfidence = 0.6 } = options;
  
  console.log('[Inference] Starting relationship inference...');
  
  // Gather inferences from different patterns
  const [coOccurrence, eventBased, sharedConnections] = await Promise.all([
    findCoOccurrencePatterns(ownerId, caseId),
    findEventBasedConnections(ownerId, caseId),
    findSharedConnectionPatterns(ownerId, caseId)
  ]);

  // Combine and deduplicate
  const allInferences = [...coOccurrence, ...eventBased, ...sharedConnections];
  const uniqueInferences = allInferences.filter(
    (inf, index, self) => 
      index === self.findIndex(i => i.source === inf.source && i.target === inf.target)
  );

  // Filter by confidence
  const highConfidenceInferences = uniqueInferences.filter(i => i.confidence >= minConfidence);
  
  console.log(`[Inference] Found ${allInferences.length} total inferences, ${highConfidenceInferences.length} above confidence threshold`);

  let relationshipsCreated = 0;
  const byType: Record<string, number> = {};

  if (autoCreate) {
    for (const inference of highConfidenceInferences) {
      const created = await createInferredRelationship(inference, ownerId, caseId);
      if (created) {
        relationshipsCreated++;
        byType[inference.type] = (byType[inference.type] || 0) + 1;
      }
    }
  }

  // Update convergence state
  if (relationshipsCreated > 0) {
    swarmDB.updateConvergenceState({
      relationshipsInferred: relationshipsCreated,
      isConverged: false,
      nextSweepAt: new Date(Date.now() + 5 * 60 * 1000)
    });
  }

  console.log(`[Inference] Completed: ${relationshipsCreated} relationships inferred`);
  
  return {
    inferencesFound: highConfidenceInferences.length,
    relationshipsCreated,
    byType
  };
}
