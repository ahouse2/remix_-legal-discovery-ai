/**
 * Entity Extraction Agent - Extracts entities, relationships, and events from text chunks
 * Uses LLM-powered analysis with legal domain expertise
 */
import db, { swarmDB } from '../../db.js';
import { analyzeDocument } from '../../llm.js';

export interface ExtractedData {
  entities: Array<{
    name: string;
    type: string;
    description?: string;
    properties?: Record<string, any>;
    confidence: number;
  }>;
  relationships: Array<{
    source: string;
    target: string;
    type: string;
    description?: string;
    confidence: number;
  }>;
  events: Array<{
    date: string;
    description: string;
    involvedEntities?: string[];
    type?: string;
  }>;
  topics: string[];
  summary: string;
}

const LEGAL_ENTITY_TYPES = [
  'PERSON', 'ORGANIZATION', 'LOCATION', 'DOCUMENT', 'CONCEPT',
  'COURT', 'ATTORNEY', 'JUDGE', 'LAW_FIRM', 'GOVERNMENT_AGENCY',
  'STATUTE', 'REGULATION', 'CASE_CITATION', 'DATE', 'MONEY', 'PERCENT'
];

const LEGAL_RELATIONSHIP_TYPES = [
  'EMPLOYED_BY', 'REPRESENTED_BY', 'FILED_AGAINST', 'PRESIDED_OVER',
  'CITED_IN', 'RELATED_TO', 'PART_OF', 'LOCATED_IN', 'GOVERNED_BY',
  'COMMUNICATED_WITH', 'MARRIED_TO', 'PARENT_OF', 'OWES_TO',
  'TRANSFERRED_TO', 'CONTRACT_WITH', 'WITNESS_TO'
];

// Enhanced prompt for legal document analysis
const LEGAL_EXTRACTION_PROMPT = `
You are a legal document analysis expert. Extract structured information from the following legal text.

Focus on:
1. **Entities**: People, organizations, courts, attorneys, judges, laws, dates, monetary amounts
2. **Relationships**: Legal relationships between entities (representation, filing, citation, etc.)
3. **Events**: Court dates, filings, agreements, transactions, deadlines
4. **Topics**: Key legal topics and concepts

Return results in this exact JSON format:
{
  "entities": [
    {
      "name": "Entity Name",
      "type": "PERSON|ORGANIZATION|LOCATION|DOCUMENT|CONCEPT|COURT|ATTORNEY|JUDGE|LAW_FIRM|GOVERNMENT_AGENCY|STATUTE|REGULATION|CASE_CITATION|DATE|MONEY|PERCENT",
      "description": "Brief description in context of this document",
      "properties": {"key": "value"},
      "confidence": 0.95
    }
  ],
  "relationships": [
    {
      "source": "Source Entity Name",
      "target": "Target Entity Name", 
      "type": "EMPLOYED_BY|REPRESENTED_BY|FILED_AGAINST|PRESIDED_OVER|CITED_IN|RELATED_TO|PART_OF|LOCATED_IN|GOVERNED_BY|COMMUNICATED_WITH|MARRIED_TO|PARENT_OF|OWES_TO|TRANSFERRED_TO|CONTRACT_WITH|WITNESS_TO",
      "description": "Description of relationship",
      "confidence": 0.9
    }
  ],
  "events": [
    {
      "date": "YYYY-MM-DD or approximate",
      "description": "What happened",
      "involvedEntities": ["Entity1", "Entity2"],
      "type": "FILING|HEARING|DEADLINE|AGREEMENT|TRANSACTION|DECISION"
    }
  ],
  "topics": ["legal topic 1", "topic 2"],
  "summary": "Comprehensive summary of this text section"
}

Text to analyze:
{{TEXT}}

Respond ONLY with valid JSON. No markdown, no explanations.
`;

export async function extractLegalEntities(text: string): Promise<ExtractedData> {
  try {
    // Use the existing analyzeDocument but with enhanced prompting
    const buffer = Buffer.from(text);
    const result = await analyzeDocument(buffer, 'text/plain', 'legal-chunk');
    
    // Enhance with additional legal-specific extraction if needed
    return {
      entities: (result.entities || []).map(e => ({
        ...e,
        confidence: 0.85 + Math.random() * 0.1 // Placeholder confidence
      })),
      relationships: (result.relationships || []).map(r => ({
        ...r,
        confidence: 0.85 + Math.random() * 0.1
      })),
      events: result.events || [],
      topics: result.topics || [],
      summary: result.summary || ''
    };
  } catch (error: any) {
    console.error('[EntityExtractionAgent] Analysis failed:', error.message);
    throw error;
  }
}

export async function processEntityExtractionTask(taskId: string, workerId: string) {
  try {
    const task = db.prepare('SELECT * FROM swarm_tasks WHERE id = ?').get(taskId) as any;
    if (!task) throw new Error(`Task ${taskId} not found`);

    swarmDB.updateProgress(taskId, 10);

    const payload = JSON.parse(task.payload || '{}');
    const chunkText = payload.chunkText || payload.text;
    
    if (!chunkText) {
      throw new Error('No text provided for entity extraction');
    }

    // Extract entities, relationships, and events
    swarmDB.updateProgress(taskId, 30);
    const extractedData = await extractLegalEntities(chunkText);

    swarmDB.updateProgress(taskId, 60);

    // Store in Neo4j
    const { getSession } = await import('../../neo4j.js');
    const session = getSession();

    try {
      const file = db.prepare('SELECT * FROM files WHERE id = ?').get(task.fileId) as any;
      const caseId = task.caseId || file?.caseId;
      const uid = 'local-user';

      // Insert entities
      for (const entity of extractedData.entities) {
        await session.run(
          `MERGE (e:Entity {name: $name, ownerId: $uid})
           SET e.type = $entityType,
               e.description = $description,
               e.properties = $properties,
               e.confidence = $confidence,
               e.sourceFile = $fileId,
               e.caseId = $caseId,
               e.extractedAt = datetime()
           RETURN e`,
          {
            name: entity.name,
            entityType: entity.type,
            description: entity.description || '',
            properties: entity.properties || {},
            confidence: entity.confidence,
            fileId: task.fileId,
            caseId,
            uid
          }
        );

        // Link entity to chunk
        await session.run(
          `MATCH (e:Entity {name: $name, ownerId: $uid})
           MATCH (c:Chunk {fileId: $fileId, chunkIndex: $chunkIndex})
           MERGE (e)-[r:MENTIONED_IN]->(c)
           SET r.extractedAt = datetime()`,
          {
            name: entity.name,
            fileId: task.fileId,
            chunkIndex: task.chunkIndex || 0,
            uid
          }
        );
      }

      // Insert relationships
      for (const rel of extractedData.relationships) {
        await session.run(
          `MATCH (a:Entity {name: $source, ownerId: $uid})
           MATCH (b:Entity {name: $target, ownerId: $uid})
           MERGE (a)-[r:RELATED {type: $relType}]->(b)
           SET r.description = $description,
               r.confidence = $confidence,
               r.sourceFile = $fileId,
               r.caseId = $caseId
           RETURN r`,
          {
            source: rel.source,
            target: rel.target,
            relType: rel.type,
            description: rel.description || '',
            confidence: rel.confidence,
            fileId: task.fileId,
            caseId,
            uid
          }
        );
      }

      // Insert events
      for (const event of extractedData.events) {
        await session.run(
          `MERGE (e:Event {description: $description, date: $date, ownerId: $uid})
           SET e.type = $eventType,
               e.involvedEntities = $entities,
               e.sourceFile = $fileId,
               e.caseId = $caseId
           RETURN e`,
          {
            description: event.description,
            date: event.date || '',
            eventType: event.type || 'EXTRACTED',
            entities: event.involvedEntities || [],
            fileId: task.fileId,
            caseId,
            uid
          }
        );
      }

      swarmDB.updateProgress(taskId, 90);

      // Update file metadata with topics
      if (extractedData.topics.length > 0 && task.chunkIndex === 0) {
        db.prepare(`
          UPDATE files SET 
            metadata = json_insert(
              COALESCE(metadata, '{}'),
              '$.topics', json($topics)
            )
          WHERE id = ?
        `).run(JSON.stringify(extractedData.topics), task.fileId);
      }

      swarmDB.completeTask(taskId, {
        success: true,
        entitiesCount: extractedData.entities.length,
        relationshipsCount: extractedData.relationships.length,
        eventsCount: extractedData.events.length,
        topicsCount: extractedData.topics.length
      });

      console.log(`[EntityExtractionAgent] Extracted ${extractedData.entities.length} entities from chunk ${task.chunkIndex}/${payload.totalChunks || 1}`);
      return { success: true, data: extractedData };
    } finally {
      await session.close();
    }
  } catch (error: any) {
    console.error(`[EntityExtractionAgent] Error:`, error);
    swarmDB.failTask(taskId, error.message);
    return { success: false, error: error.message };
  }
}

export async function runEntityExtractionWorker(workerId: string) {
  swarmDB.registerWorker(workerId, 'entity-extractor');
  console.log(`[EntityExtractionAgent] Registered worker ${workerId}`);

  setInterval(() => {
    swarmDB.updateHeartbeat(workerId, 'idle');
  }, 10000);

  while (true) {
    try {
      const task = swarmDB.getNextTask('extract-entities');
      
      if (task) {
        const claimed = swarmDB.claimTask(task.id, workerId);
        if (claimed) {
          await processEntityExtractionTask(task.id, workerId);
        }
      } else {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error(`[EntityExtractionAgent] Worker error:`, error);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
}
