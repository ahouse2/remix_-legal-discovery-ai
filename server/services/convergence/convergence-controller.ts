/**
 * Convergence Controller - Manages background graph refinement loops
 * Coordinates entity resolution and relationship inference agents
 */

import db, { swarmDB } from '../db.js';
import { runEntityResolution } from './entity-resolution-agent.js';
import { runRelationshipInference } from './inference-agent.js';
import { getSession } from '../neo4j.js';

export interface ConvergenceReport {
  sweepId: string;
  timestamp: string;
  entitiesResolved: number;
  relationshipsInferred: number;
  graphStability: number;
  isConverged: boolean;
  nextSweepAt: string;
}

async function calculateGraphStability(ownerId: string = 'local-user'): Promise<number> {
  const session = getSession();
  
  try {
    // Calculate stability based on recent changes
    const result = await session.run(`
      MATCH (e:Entity {ownerId: $ownerId})
      OPTIONAL MATCH (e)-[r]-(other:Entity {ownerId: $ownerId})
      
      WITH 
        count(DISTINCT e) as entityCount,
        count(DISTINCT r) as relationshipCount,
        avg(size(e.name)) as avgNameLength
      
      RETURN {
        entityCount: entityCount,
        relationshipCount: relationshipCount,
        avgNameLength: avgNameLength
      } as stats
    `, { ownerId });

    const stats = result.records[0]?.get('stats');
    if (!stats) return 0;

    const entityCount = stats.entityCount.toNumber();
    const relationshipCount = stats.relationshipCount.toNumber();
    
    // Stability metric: ratio of relationships to entities
    // Higher ratio suggests more interconnected (stable) graph
    const ratio = entityCount > 0 ? relationshipCount / entityCount : 0;
    
    // Normalize to 0-1 scale (assuming 5+ relationships per entity is very stable)
    const stability = Math.min(1.0, ratio / 5);
    
    return Math.round(stability * 100) / 100;
  } catch (error) {
    console.error('[Convergence] Error calculating stability:', error);
    return 0;
  } finally {
    await session.close();
  }
}

async function computeGraphHash(ownerId: string): Promise<string> {
  const session = getSession();
  
  try {
    const crypto = await import('crypto');
    
    const result = await session.run(`
      MATCH (e:Entity {ownerId: $ownerId})
      OPTIONAL MATCH (e)-[r]-(other:Entity {ownerId: $ownerId})
      WITH e.name as name, e.type as type, type(r) as relType
      WITH name, type, collect(DISTINCT relType) as relationshipTypes
      ORDER BY name
      WITH collect({
        name: name,
        type: type,
        relationships: relationshipTypes
      }) as entities
      
      RETURN entities
    `, { ownerId });

    const entities = result.records[0]?.get('entities') || [];
    const hash = crypto.createHash('sha256')
      .update(JSON.stringify(entities))
      .digest('hex')
      .substring(0, 16);

    return hash;
  } catch (error) {
    console.error('[Convergence] Error computing graph hash:', error);
    return 'unknown';
  } finally {
    await session.close();
  }
}

export async function runConvergenceSweep(
  options: {
    ownerId?: string;
    caseId?: string;
    force?: boolean;
  } = {}
): Promise<ConvergenceReport> {
  const { 
    ownerId = 'local-user', 
    caseId, 
    force = false 
  } = options;

  const sweepId = `sweep-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  const timestamp = new Date().toISOString();
  
  console.log(`[Convergence] Starting sweep ${sweepId}...`);

  // Check if sweep is needed
  const currentState = swarmDB.getConvergenceState();
  
  if (!force && currentState?.isConverged === 1) {
    const nextSweep = currentState.nextSweepAt ? new Date(currentState.nextSweepAt) : null;
    if (nextSweep && nextSweep > new Date()) {
      console.log('[Convergence] Graph is converged, skipping sweep');
      return {
        sweepId,
        timestamp,
        entitiesResolved: 0,
        relationshipsInferred: 0,
        graphStability: currentState.convergenceScore || 0,
        isConverged: true,
        nextSweepAt: nextSweep.toISOString()
      };
    }
  }

  // Run entity resolution
  console.log('[Convergence] Running entity resolution...');
  const entityResult = await runEntityResolution(ownerId, caseId, {
    autoMerge: true,
    confidenceThreshold: 0.85
  });

  // Run relationship inference
  console.log('[Convergence] Running relationship inference...');
  const inferenceResult = await runRelationshipInference(ownerId, caseId, {
    autoCreate: true,
    minConfidence: 0.65
  });

  // Calculate new stability
  const stability = await calculateGraphStability(ownerId);
  const graphHash = await computeGraphHash(ownerId);
  
  // Determine if converged (no significant changes in last sweep)
  const hasChanges = entityResult.entitiesMerged > 0 || inferenceResult.relationshipsCreated > 0;
  const isConverged = !hasChanges && stability > 0.7;

  // Update convergence state
  swarmDB.updateConvergenceState({
    entitiesResolved: entityResult.entitiesMerged,
    relationshipsInferred: inferenceResult.relationshipsCreated,
    graphHash,
    isConverged,
    convergenceScore: stability,
    nextSweepAt: new Date(Date.now() + (currentState?.sweepIntervalMinutes || 5) * 60 * 1000)
  });

  console.log(`[Convergence] Sweep ${sweepId} completed:`, {
    entitiesResolved: entityResult.entitiesMerged,
    relationshipsInferred: inferenceResult.relationshipsCreated,
    stability,
    converged: isConverged
  });

  return {
    sweepId,
    timestamp,
    entitiesResolved: entityResult.entitiesMerged,
    relationshipsInferred: inferenceResult.relationshipsCreated,
    graphStability: stability,
    isConverged,
    nextSweepAt: new Date(Date.now() + (currentState?.sweepIntervalMinutes || 5) * 60 * 1000).toISOString()
  };
}

export async function startConvergenceEngine() {
  console.log('[Convergence] Starting convergence engine...');

  // Initial sweep after startup (delayed by 30 seconds)
  setTimeout(async () => {
    try {
      console.log('[Convergence] Running initial convergence sweep...');
      await runConvergenceSweep({ force: true });
    } catch (error) {
      console.error('[Convergence] Initial sweep error:', error);
    }
  }, 30000);

  // Periodic sweeps based on interval
  setInterval(async () => {
    try {
      const currentState = swarmDB.getConvergenceState();
      
      if (currentState?.isConverged === 1) {
        const nextSweep = currentState.nextSweepAt ? new Date(currentState.nextSweepAt) : null;
        if (nextSweep && nextSweep > new Date()) {
          return; // Skip, not time yet
        }
      }

      await runConvergenceSweep();
    } catch (error) {
      console.error('[Convergence] Periodic sweep error:', error);
    }
  }, 60000); // Check every minute

  console.log('[Convergence] Convergence engine started');
}

export async function getConvergenceStatus(): Promise<{
  isConverged: boolean;
  stability: number;
  lastSweepAt: string | null;
  nextSweepAt: string | null;
  totalEntitiesResolved: number;
  totalRelationshipsInferred: number;
}> {
  const state = swarmDB.getConvergenceState();
  
  return {
    isConverged: state?.isConverged === 1,
    stability: state?.convergenceScore || 0,
    lastSweepAt: state?.lastSweepAt || null,
    nextSweepAt: state?.nextSweepAt || null,
    totalEntitiesResolved: state?.entitiesResolved || 0,
    totalRelationshipsInferred: state?.relationshipsInferred || 0
  };
}

export async function triggerManualSweep(caseId?: string): Promise<ConvergenceReport> {
  console.log('[Convergence] Manual sweep triggered');
  return await runConvergenceSweep({ caseId, force: true });
}
