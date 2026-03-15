/**
 * Entity Resolution Agent - Identifies and merges duplicate entities in Neo4j
 * Uses fuzzy matching, alias detection, and contextual similarity
 */

import { getSession } from '../neo4j.js';
import db, { swarmDB } from '../db.js';
import { refineGraph } from '../llm.js';

export interface DuplicatePair {
  entity1: {
    id: string;
    name: string;
    type: string;
    description?: string;
  };
  entity2: {
    id: string;
    name: string;
    type: string;
    description?: string;
  };
  confidence: number;
  reason: string;
}

// Name similarity heuristics
function calculateNameSimilarity(name1: string, name2: string): number {
  const normalize = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
  const n1 = normalize(name1);
  const n2 = normalize(name2);
  
  if (n1 === n2) return 1.0;
  if (n1.includes(n2) || n2.includes(n1)) return 0.8;
  
  // Check for common abbreviations
  const parts1 = n1.split(/[\s._-]+/);
  const parts2 = n2.split(/[\s._-]+/);
  
  if (parts1.length > 1 && parts2.length > 1) {
    const initials1 = parts1.map(p => p[0]).join('');
    const initials2 = parts2.map(p => p[0]).join('');
    if (initials1 === initials2) return 0.7;
  }
  
  // Levenshtein distance for close matches
  const maxLen = Math.max(n1.length, n2.length);
  if (maxLen < 3) return 0;
  
  let distance = 0;
  for (let i = 0; i < Math.min(n1.length, n2.length); i++) {
    if (n1[i] !== n2[i]) distance++;
  }
  distance += Math.abs(n1.length - n2.length);
  
  return Math.max(0, 1 - (distance / maxLen));
}

async function findDuplicateEntities(ownerId: string, caseId?: string): Promise<DuplicatePair[]> {
  const session = getSession();
  
  try {
    // Query to find potential duplicates based on name similarity and type
    const caseFilter = caseId ? `AND e.caseId = '${caseId}'` : '';
    
    const result = await session.run(`
      MATCH (e:Entity {ownerId: $ownerId}) ${caseFilter}
      WITH e ORDER BY e.name
      WITH collect(e) as entities
      UNWIND entities as e1
      UNWIND entities as e2
      WITH e1, e2
      WHERE e1.id < e2.id 
        AND e1.type = e2.type
        AND (
          toLower(e1.name) CONTAINS toLower(e2.name) OR
          toLower(e2.name) CONTAINS toLower(e1.name) OR
          e1.name STARTS WITH e2.name[0..min(size(e2.name), 5)] OR
          e2.name STARTS WITH e1.name[0..min(size(e1.name), 5)]
        )
      RETURN {
        entity1: {id: e1.elementId, name: e1.name, type: e1.type, description: e1.description},
        entity2: {id: e2.elementId, name: e2.name, type: e2.type, description: e2.description},
        similarity: 0.8
      } as match
      LIMIT 100
    `, { ownerId, caseId: caseId || null });

    const duplicates: DuplicatePair[] = [];
    
    for (const record of result.records) {
      const match = record.get('match');
      if (match) {
        duplicates.push({
          entity1: match.entity1,
          entity2: match.entity2,
          confidence: match.similarity,
          reason: 'Name similarity and same type'
        });
      }
    }

    return duplicates;
  } catch (error) {
    console.error('[EntityResolution] Error finding duplicates:', error);
    return [];
  } finally {
    await session.close();
  }
}

async function mergeEntities(
  keepEntity: { id: string; name: string },
  mergeEntity: { id: string; name: string }
): Promise<{ merged: boolean; relationshipsMerged: number }> {
  const session = getSession();
  
  try {
    // Merge the duplicate into the primary entity
    // Transfer all relationships and update references
    const result = await session.run(`
      MATCH (keep:Entity {elementId: $keepId})
      MATCH (merge:Entity {elementId: $mergeId})
      
      // Transfer incoming relationships
      MATCH (other)-[r]->(merge)
      WHERE other <> keep
      MERGE (other)-[r2:$(type(r))]->(keep)
      SET r2 = r
      DELETE r
      
      // Transfer outgoing relationships
      MATCH (merge)-[r]->(other)
      WHERE other <> keep
      MERGE (keep)-[r2:$(type(r))]->(other)
      SET r2 = r
      DELETE r
      
      // Merge descriptions if both have them
      SET keep.description = CASE 
        WHEN keep.description IS NULL OR keep.description = '' THEN merge.description
        ELSE keep.description + '\\n\\n[Merged] ' + merge.description
      END
      
      // Delete the duplicate
      DETACH DELETE merge
      
      RETURN count(DISTINCT r) as relationshipsMerged
    `, { keepId: keepEntity.id, mergeId: mergeEntity.id });

    const relationshipsMerged = result.records[0]?.get('relationshipsMerged')?.toNumber() || 0;

    // Also update in SQLite
    const sqliteKeep = db.prepare('SELECT * FROM entities WHERE id = ?').get(keepEntity.id) as any;
    const sqliteMerge = db.prepare('SELECT * FROM entities WHERE id = ?').get(mergeEntity.id) as any;
    
    if (sqliteMerge && !sqliteKeep) {
      // Update the keep entity with merged data if it exists in SQLite
      db.prepare(`
        UPDATE entities 
        SET description = COALESCE(entities.description, '') || '\n\n[Merged] ' || ?
        WHERE id = ?
      `).run(sqliteMerge.description, keepEntity.id);
    } else if (sqliteMerge) {
      // Delete the merged entity from SQLite
      db.prepare('DELETE FROM entities WHERE id = ?').run(mergeEntity.id);
    }

    return { merged: true, relationshipsMerged };
  } catch (error: any) {
    console.error('[EntityResolution] Error merging entities:', error);
    return { merged: false, relationshipsMerged: 0 };
  } finally {
    await session.close();
  }
}

export async function runEntityResolution(
  ownerId: string = 'local-user',
  caseId?: string,
  options: { autoMerge?: boolean; confidenceThreshold?: number } = {}
): Promise<{
  duplicatesFound: number;
  entitiesMerged: number;
  relationshipsConsolidated: number;
}> {
  const { autoMerge = true, confidenceThreshold = 0.85 } = options;
  
  console.log('[EntityResolution] Starting entity resolution...');
  
  const duplicates = await findDuplicateEntities(ownerId, caseId);
  console.log(`[EntityResolution] Found ${duplicates.length} potential duplicate pairs`);

  let entitiesMerged = 0;
  let relationshipsConsolidated = 0;

  for (const dup of duplicates) {
    if (dup.confidence >= confidenceThreshold) {
      if (autoMerge) {
        const result = await mergeEntities(dup.entity1, dup.entity2);
        if (result.merged) {
          entitiesMerged++;
          relationshipsConsolidated += result.relationshipsMerged;
          console.log(`[EntityResolution] Merged "${dup.entity2.name}" into "${dup.entity1.name}"`);
        }
      } else {
        console.log(`[EntityResolution] Would merge "${dup.entity2.name}" into "${dup.entity1.name}" (confidence: ${dup.confidence})`);
      }
    }
  }

  // Update convergence state
  if (entitiesMerged > 0) {
    swarmDB.updateConvergenceState({
      entitiesResolved: entitiesMerged,
      isConverged: false,
      nextSweepAt: new Date(Date.now() + 5 * 60 * 1000) // 5 minutes
    });
  }

  console.log(`[EntityResolution] Completed: ${entitiesMerged} entities merged, ${relationshipsConsolidated} relationships consolidated`);
  
  return {
    duplicatesFound: duplicates.length,
    entitiesMerged,
    relationshipsConsolidated
  };
}
