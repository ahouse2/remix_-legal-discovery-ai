/**
 * Convergence Module - Continuous Knowledge Graph Refinement
 * 
 * Automatically improves graph quality through:
 * - Entity Resolution: Merges duplicate entities
 * - Relationship Inference: Discovers hidden connections
 * - Stability Monitoring: Tracks graph convergence
 */

export {
  runConvergenceSweep,
  startConvergenceEngine,
  getConvergenceStatus,
  triggerManualSweep
} from './convergence-controller.js';

export {
  runEntityResolution
} from './entity-resolution-agent.js';

export {
  runRelationshipInference
} from './inference-agent.js';

export type {
  ConvergenceReport
} from './convergence-controller.js';

export type {
  DuplicatePair,
  InferredRelationship
} from './entity-resolution-agent.js';
