import { startParallelWorkers, stopParallelWorkers } from './parallel-workers.js';

let active = false;

/**
 * Start parallel worker pool for file processing
 * This replaces the single-worker loop with multiple concurrent workers
 */
export function startWorkers() {
  if (active) return;
  active = true;
  
  console.log('🚀 Starting PARALLEL worker pool...');
  startParallelWorkers();
}

/**
 * Stop all parallel workers
 */
export function stopWorkers() {
  active = false;
  console.log('⏹️ Stopping PARALLEL worker pool...');
  stopParallelWorkers();
}

// Re-export utility functions for external use
export { 
  getWorkerPoolStatus, 
  queueFilesForProcessing, 
  getBatchProgress 
} from './parallel-workers.js';
