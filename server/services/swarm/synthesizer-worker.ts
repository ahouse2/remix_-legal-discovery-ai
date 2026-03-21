/**
 * Synthesizer Worker - Merges document chunks into final summaries
 * Aggregates embeddings, entities, relationships from parallel processing
 * Enhanced with timeline generation and event clustering
 */

import db, { swarmDB } from '../db.js';
import { getSession } from '../neo4j.js';
import { generateTimelineSuggestions, extractAndEnhanceEvents } from '../synthesizer/timeline-generation.js';

export interface SynthesisResult {
  fileId: string;
  summary: string;
  entities: Array<{
    name: string;
    type: string;
    description?: string;
    properties?: Record<string, any>;
  }>;
  relationships: Array<{
    source: string;
    target: string;
    type: string;
    description?: string;
  }>;
  events: Array<{
    date: string;
    description: string;
    involvedEntities?: string[];
  }>;
  topics: string[];
  embedding: number[];
  metadata: {
    totalChunks: number;
    processedChunks: number;
    mergedAt: string;
  };
}

function mergeEntities(allEntities: Array<any>[]): Array<any> {
  const entityMap = new Map<string, any>();

  for (const entityList of allEntities) {
    if (!entityList) continue;
    
    for (const entity of entityList) {
      const key = `${entity.name.toLowerCase()}_${entity.type}`;
      
      if (entityMap.has(key)) {
        // Merge with existing entity
        const existing = entityMap.get(key);
        if (entity.description && !existing.description) {
          existing.description = entity.description;
        }
        if (entity.properties) {
          existing.properties = { ...existing.properties, ...entity.properties };
        }
      } else {
        entityMap.set(key, { ...entity });
      }
    }
  }

  return Array.from(entityMap.values());
}

function mergeRelationships(allRelationships: Array<any>[]): Array<any> {
  const relationshipMap = new Map<string, any>();

  for (const relList of allRelationships) {
    if (!relList) continue;
    
    for (const rel of relList) {
      const key = `${rel.source.toLowerCase()}_${rel.target.toLowerCase()}_${rel.type}`;
      
      if (!relationshipMap.has(key)) {
        relationshipMap.set(key, { ...rel });
      }
    }
  }

  return Array.from(relationshipMap.values());
}

function mergeEvents(allEvents: Array<any>[]): Array<any> {
  const eventMap = new Map<string, any>();

  for (const eventList of allEvents) {
    if (!eventList) continue;
    
    for (const event of eventList) {
      const key = `${event.date}_${event.description.substring(0, 50).toLowerCase()}`;
      
      if (!eventMap.has(key)) {
        eventMap.set(key, { ...event });
      } else {
        // Merge involved entities
        const existing = eventMap.get(key);
        if (event.involvedEntities) {
          existing.involvedEntities = [
            ...new Set([...(existing.involvedEntities || []), ...event.involvedEntities])
          ];
        }
      }
    }
  }

  return Array.from(eventMap.values());
}

function averageEmbeddings(embeddings: number[][]): number[] {
  if (embeddings.length === 0) return [];
  
  const dimensions = embeddings[0].length;
  const averaged = new Array(dimensions).fill(0);

  for (const embedding of embeddings) {
    for (let i = 0; i < dimensions; i++) {
      averaged[i] += embedding[i] / embeddings.length;
    }
  }

  return averaged;
}

function generateSummary(chunks: Array<{ text?: string; analysis?: any }>): string {
  const analyses = chunks.filter(c => c.analysis).map(c => c.analysis);
  
  if (analyses.length === 0) {
    return 'Document processed successfully.';
  }

  if (analyses.length === 1) {
    return analyses[0].summary || 'Document analyzed.';
  }

  // Merge summaries from multiple chunks
  const summaries = analyses.map(a => a.summary).filter(Boolean);
  
  if (summaries.length > 0) {
    return `Combined analysis of ${chunks.length} chunks: ${summaries.join(' ')}`;
  }

  return `Document processed across ${chunks.length} chunks.`;
}

function extractTopics(allAnalyses: Array<any>[]): string[] {
  const topicSet = new Set<string>();

  for (const analysisList of allAnalyses) {
    if (!analysisList) continue;
    
    for (const analysis of analysisList) {
      if (analysis.topics) {
        for (const topic of analysis.topics) {
          topicSet.add(topic);
        }
      }
    }
  }

  return Array.from(topicSet);
}

export async function synthesizeDocument(fileId: string): Promise<SynthesisResult> {
  // Get all completed tasks for this file
  const tasks = db.prepare(`
    SELECT * FROM swarm_tasks 
    WHERE fileId = ? AND status = 'completed'
    ORDER BY chunkIndex ASC
  `).all(fileId) as any[];

  if (tasks.length === 0) {
    throw new Error(`No completed tasks found for file ${fileId}`);
  }

  // Extract results from tasks
  const chunkResults = tasks.map(task => {
    try {
      return JSON.parse(task.result || '{}');
    } catch (e) {
      console.error('Failed to parse task result:', e);
      return {};
    }
  });

  // Collect all entities, relationships, events from analyses
  const allEntities = chunkResults
    .filter(r => r.analysis?.entities)
    .map(r => r.analysis.entities);
  
  const allRelationships = chunkResults
    .filter(r => r.analysis?.relationships)
    .map(r => r.analysis.relationships);
  
  const allEvents = chunkResults
    .filter(r => r.analysis?.events)
    .map(r => r.analysis.events);

  const allEmbeddings = chunkResults
    .filter(r => r.embedding && Array.isArray(r.embedding))
    .map(r => r.embedding);

  // Merge results
  const mergedEntities = mergeEntities(allEntities);
  const mergedRelationships = mergeRelationships(allRelationships);
  const mergedEvents = mergeEvents(allEvents);
  const mergedEmbedding = averageEmbeddings(allEmbeddings);
  const mergedTopics = extractTopics(chunkResults.map(r => r.analysis ? [r.analysis] : []).filter(Boolean));

  const summary = generateSummary(chunkResults);

  return {
    fileId,
    summary,
    entities: mergedEntities,
    relationships: mergedRelationships,
    events: mergedEvents,
    topics: mergedTopics,
    embedding: mergedEmbedding,
    metadata: {
      totalChunks: tasks.length,
      processedChunks: tasks.filter(t => t.status === 'completed').length,
      mergedAt: new Date().toISOString()
    }
  };
}

async function saveToDatabase(synthesis: SynthesisResult, caseId?: string) {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(synthesis.fileId) as any;
  if (!file) throw new Error(`File ${synthesis.fileId} not found`);

  const ownerId = 'local-user';

  // Update file with summary and embedding
  db.prepare(`
    UPDATE files 
    SET summary = ?, topics = ?, embedding = ?, processed = 1
    WHERE id = ?
  `).run(
    synthesis.summary,
    JSON.stringify(synthesis.topics),
    JSON.stringify(synthesis.embedding),
    synthesis.fileId
  );

  // Save entities
  const stmtEntity = db.prepare(`
    INSERT INTO entities (name, type, description, properties, fileId, ownerId, caseId)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const entity of synthesis.entities) {
    stmtEntity.run(
      entity.name,
      entity.type,
      entity.description || null,
      entity.properties ? JSON.stringify(entity.properties) : null,
      synthesis.fileId,
      ownerId,
      caseId || file.caseId
    );
  }

  // Save relationships
  if (synthesis.relationships.length > 0) {
    const stmtRel = db.prepare(`
      INSERT INTO relationships (sourceEntity, targetEntity, type, description, fileId, ownerId, caseId)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const rel of synthesis.relationships) {
      stmtRel.run(
        rel.source,
        rel.target,
        rel.type,
        rel.description || null,
        synthesis.fileId,
        ownerId,
        caseId || file.caseId
      );
    }
  }

  // Save events
  const stmtEvent = db.prepare(`
    INSERT INTO events (date, description, involvedEntities, fileId, ownerId, caseId)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const event of synthesis.events) {
    stmtEvent.run(
      event.date,
      event.description,
      event.involvedEntities ? JSON.stringify(event.involvedEntities) : null,
      synthesis.fileId,
      ownerId,
      caseId || file.caseId
    );
  }

  console.log(`[SynthesizerWorker] Saved ${synthesis.entities.length} entities, ${synthesis.relationships.length} relationships, ${synthesis.events.length} events to SQLite`);

  // === NEW: Generate timeline suggestions after saving events ===
  try {
    console.log('[SynthesizerWorker] Generating timeline suggestions...');
    const suggestions = await generateTimelineSuggestions(ownerId, caseId || file.caseId);
    
    if (suggestions.length > 0) {
      // Save suggestions to database for later retrieval
      const stmtSuggestion = db.prepare(`
        INSERT INTO timeline_suggestions (name, description, filterType, filterValue, eventCount, confidence, caseId, ownerId, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      
      for (const suggestion of suggestions) {
        stmtSuggestion.run(
          suggestion.name,
          suggestion.description,
          suggestion.filterType,
          suggestion.filterValue || null,
          suggestion.eventCount,
          suggestion.confidence,
          caseId || file.caseId,
          ownerId,
          new Date().toISOString()
        );
      }
      
      console.log(`[SynthesizerWorker] Generated ${suggestions.length} timeline suggestions`);
    }
  } catch (error: any) {
    console.error('[SynthesizerWorker] Timeline generation error:', error.message);
  }
}

async function saveToNeo4j(synthesis: SynthesisResult, caseId?: string) {
  const session = getSession();
  const ownerId = 'local-user';
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(synthesis.fileId) as any;

  try {
    // Create/update EvidenceFile node
    await session.run(
      `MERGE (f:EvidenceFile {id: $fileId})
       SET f.name = $name, f.summary = $summary, f.mimeType = $mimeType, f.ownerId = $uid`,
      { 
        fileId: synthesis.fileId, 
        name: file.name, 
        summary: synthesis.summary, 
        mimeType: file.mimeType, 
        uid: ownerId 
      }
    );

    // Create Entity nodes
    for (const entity of synthesis.entities) {
      await session.run(
        `MERGE (ent:Entity {name: $name, ownerId: $uid})
         SET ent.type = $type, ent.description = $description, ent.properties = $properties
         MERGE (f:EvidenceFile {id: $fileId})
         MERGE (f)-[:MENTIONS]->(ent)`,
        { 
          name: entity.name, 
          type: entity.type || 'UNKNOWN', 
          description: entity.description || '',
          properties: entity.properties ? JSON.stringify(entity.properties) : '',
          fileId: synthesis.fileId, 
          uid: ownerId 
        }
      );
    }

    // Create relationships
    for (const rel of synthesis.relationships) {
      const relType = (rel.type || 'RELATED_TO').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      await session.run(
        `MERGE (source:Entity {name: $sourceName, ownerId: $uid})
         MERGE (target:Entity {name: $targetName, ownerId: $uid})
         MERGE (source)-[r:${relType}]->(target)
         SET r.description = $description, r.fileId = $fileId`,
        {
          sourceName: rel.source,
          targetName: rel.target,
          description: rel.description || '',
          fileId: synthesis.fileId,
          uid: ownerId
        }
      );
    }

    // Create events
    for (const event of synthesis.events) {
      await session.run(
        `MERGE (e:Event {description: $description, ownerId: $uid})
         SET e.date = $date
         MERGE (f:EvidenceFile {id: $fileId})
         MERGE (f)-[:REVEALS_FACT]->(e)`,
        { 
          description: event.description, 
          date: event.date || 'Unknown', 
          fileId: synthesis.fileId, 
          uid: ownerId 
        }
      );

      if (event.involvedEntities && event.involvedEntities.length > 0) {
        for (const entityName of event.involvedEntities) {
          await session.run(
            `MERGE (e:Event {description: $description, ownerId: $uid})
             MERGE (ent:Entity {name: $entityName, ownerId: $uid})
             MERGE (e)-[:INVOLVES]->(ent)`,
            { description: event.description, entityName, uid: ownerId }
          );
        }
      }
    }

    // Create topic nodes
    for (const topic of synthesis.topics) {
      await session.run(
        `MERGE (t:LegalTheory {name: $topic, ownerId: $uid})
         MERGE (f:EvidenceFile {id: $fileId})
         MERGE (f)-[:SUPPORTS_THEORY]->(t)`,
        { topic, fileId: synthesis.fileId, uid: ownerId }
      );
    }

    console.log(`[SynthesizerWorker] Saved graph data to Neo4j for file ${synthesis.fileId}`);
  } catch (err) {
    console.error('[SynthesizerWorker] Neo4j save error:', err);
    throw err;
  } finally {
    await session.close();
  }
}

export async function processSynthesisTask(taskId: string, workerId: string) {
  try {
    const task = db.prepare('SELECT * FROM swarm_tasks WHERE id = ?').get(taskId) as any;
    if (!task) throw new Error(`Task ${taskId} not found`);

    swarmDB.updateProgress(taskId, 10);

    // Wait for all child tasks to complete
    const childTasks = db.prepare(`
      SELECT * FROM swarm_tasks 
      WHERE parentId = ? OR (fileId = ? AND chunkIndex > 0)
    `).all(task.id, task.fileId) as any[];

    const pendingChildTasks = childTasks.filter(t => t.status !== 'completed' && t.status !== 'failed');
    
    if (pendingChildTasks.length > 0) {
      console.log(`[SynthesizerWorker] Waiting for ${pendingChildTasks.length} child tasks to complete`);
      swarmDB.failTask(taskId, `Waiting for ${pendingChildTasks.length} child tasks`);
      return { success: false, waiting: true, pendingCount: pendingChildTasks.length };
    }

    swarmDB.updateProgress(taskId, 30);

    // Synthesize results
    const synthesis = await synthesizeDocument(task.fileId);

    swarmDB.updateProgress(taskId, 60);

    // Save to databases
    await saveToDatabase(synthesis, task.caseId);

    swarmDB.updateProgress(taskId, 80);

    await saveToNeo4j(synthesis, task.caseId);

    swarmDB.updateProgress(taskId, 100);

    // Complete synthesis task
    swarmDB.completeTask(taskId, {
      success: true,
      synthesis,
      savedToSQLite: true,
      savedToNeo4j: true
    });

    console.log(`[SynthesizerWorker] Completed synthesis for file ${task.fileId}`);
    return { success: true, synthesis };
  } catch (error: any) {
    console.error(`[SynthesizerWorker] Error processing task ${taskId}:`, error);
    swarmDB.failTask(taskId, error.message);
    return { success: false, error: error.message };
  }
}

export async function registerSynthesizerWorker(workerId: string) {
  swarmDB.registerWorker(workerId, 'synthesizer');
  console.log(`[SynthesizerWorker] Registered worker ${workerId}`);

  setInterval(() => {
    swarmDB.updateHeartbeat(workerId, 'idle');
  }, 10000);
}

export async function runSynthesizerWorker(workerId: string) {
  registerSynthesizerWorker(workerId);
  console.log(`[SynthesizerWorker] Starting worker loop for ${workerId}`);

  while (true) {
    try {
      const task = swarmDB.getNextTask('synthesize');
      
      if (task) {
        const claimed = swarmDB.claimTask(task.id, workerId);
        if (claimed) {
          console.log(`[SynthesizerWorker] Processing synthesis task ${task.id}`);
          await processSynthesisTask(task.id, workerId);
        }
      } else {
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    } catch (error) {
      console.error(`[SynthesizerWorker] Error in worker loop:`, error);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
}
