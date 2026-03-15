/**
 * Swarm Coordinator - Central orchestration for parallel document processing
 * Monitors task queue, dispatches work to specialized workers, tracks progress
 */

import db, { swarmDB } from '../db.js';
import { classifyDocument } from './classifier-worker.js';

export interface ProcessingOptions {
  caseId?: string;
  priority?: 'high' | 'medium' | 'low';
  skipClassification?: boolean;
}

export async function queueFileForProcessing(
  fileId: string,
  options: ProcessingOptions = {}
): Promise<string> {
  const taskId = `classify-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  
  const priority = options.priority === 'high' ? 10 : options.priority === 'medium' ? 5 : 1;

  swarmDB.createTask({
    id: taskId,
    type: 'classify',
    fileId,
    caseId: options.caseId,
    payload: {
      skipClassification: options.skipClassification || false
    },
    priority
  });

  console.log(`[Coordinator] Queued file ${fileId} for processing (task: ${taskId})`);
  return taskId;
}

export async function processFileBatch(fileIds: string[], caseId?: string): Promise<string[]> {
  const taskIds: string[] = [];

  for (const fileId of fileIds) {
    const taskId = await queueFileForProcessing(fileId, { caseId });
    taskIds.push(taskId);
  }

  console.log(`[Coordinator] Queued batch of ${fileIds.length} files`);
  return taskIds;
}

export async function getProcessingProgress(fileId: string): Promise<{
  status: string;
  totalTasks: number;
  completedTasks: number;
  failedTasks: number;
  pendingTasks: number;
  currentStage?: string;
}> {
  const tasks = db.prepare(`
    SELECT * FROM swarm_tasks 
    WHERE fileId = ?
    ORDER BY createdAt ASC
  `).all(fileId) as any[];

  if (tasks.length === 0) {
    return {
      status: 'not_started',
      totalTasks: 0,
      completedTasks: 0,
      failedTasks: 0,
      pendingTasks: 0
    };
  }

  const completed = tasks.filter(t => t.status === 'completed').length;
  const failed = tasks.filter(t => t.status === 'failed').length;
  const pending = tasks.filter(t => t.status === 'pending' || t.status === 'claimed' || t.status === 'processing').length;

  // Determine current stage
  let currentStage: string | undefined;
  const lastCompletedTask = tasks.filter(t => t.status === 'completed').pop();
  
  if (lastCompletedTask) {
    const nextTask = tasks.find(t => t.parentId === lastCompletedTask.id && t.status === 'pending');
    if (nextTask) {
      currentStage = nextTask.type;
    } else if (lastCompletedTask.type === 'classify') {
      currentStage = 'extract';
    } else if (lastCompletedTask.type === 'extract' || lastCompletedTask.type === 'vision') {
      currentStage = 'embed';
    } else if (lastCompletedTask.type === 'embed') {
      currentStage = 'synthesize';
    }
  } else {
    const firstTask = tasks[0];
    if (firstTask) {
      currentStage = firstTask.type;
    }
  }

  return {
    status: failed > 0 ? 'failed' : completed === tasks.length ? 'completed' : 'processing',
    totalTasks: tasks.length,
    completedTasks: completed,
    failedTasks: failed,
    pendingTasks: pending,
    currentStage
  };
}

export async function cleanupStaleTasks() {
  // Mark tasks as failed if they've been processing for too long (> 5 minutes)
  const staleTasks = db.prepare(`
    SELECT * FROM swarm_tasks 
    WHERE status = 'processing' 
    AND startedAt < datetime('now', '-5 minutes')
  `).all() as any[];

  for (const task of staleTasks) {
    swarmDB.failTask(task.id, 'Task timed out - worker may have crashed');
    console.log(`[Coordinator] Marked stale task ${task.id} as failed`);
  }

  // Clean up dead workers
  swarmDB.cleanupDeadWorkers();

  // Re-queue orphaned tasks (claimed by dead workers)
  const orphanedTasks = db.prepare(`
    SELECT * FROM swarm_tasks 
    WHERE status = 'processing' 
    AND claimedBy IN (SELECT id FROM swarm_workers WHERE status = 'dead')
  `).all() as any[];

  for (const task of orphanedTasks) {
    db.prepare(`
      UPDATE swarm_tasks 
      SET status = 'pending', claimedBy = NULL, startedAt = NULL, updatedAt = datetime('now')
      WHERE id = ?
    `).run(task.id);
    console.log(`[Coordinator] Re-queued orphaned task ${task.id}`);
  }

  return {
    staleTasksCleaned: staleTasks.length,
    orphanedTasksRequeued: orphanedTasks.length
  };
}

export async function getSwarmStatus() {
  const workers = swarmDB.getActiveWorkers();
  const pendingTasks = swarmDB.getPendingTasksCount();
  const convergenceState = swarmDB.getConvergenceState();

  const workerStats: Record<string, { idle: number; busy: number }> = {};
  
  for (const worker of workers) {
    if (!workerStats[worker.role]) {
      workerStats[worker.role] = { idle: 0, busy: 0 };
    }
    if (worker.status === 'idle') {
      workerStats[worker.role].idle++;
    } else if (worker.status === 'busy') {
      workerStats[worker.role].busy++;
    }
  }

  return {
    workers: {
      total: workers.length,
      byRole: workerStats
    },
    tasks: {
      pending: pendingTasks,
      processing: (db.prepare("SELECT COUNT(*) as count FROM swarm_tasks WHERE status = 'processing'").get() as any)?.count || 0,
      completed: (db.prepare("SELECT COUNT(*) as count FROM swarm_tasks WHERE status = 'completed'").get() as any)?.count || 0,
      failed: (db.prepare("SELECT COUNT(*) as count FROM swarm_tasks WHERE status = 'failed'").get() as any)?.count || 0
    },
    convergence: convergenceState
  };
}

export async function startCoordinator() {
  console.log('[Coordinator] Starting swarm coordinator...');

  // Run cleanup every minute
  setInterval(async () => {
    try {
      const result = await cleanupStaleTasks();
      if (result.staleTasksCleaned > 0 || result.orphanedTasksRequeued > 0) {
        console.log('[Coordinator] Cleanup completed:', result);
      }
    } catch (error) {
      console.error('[Coordinator] Cleanup error:', error);
    }
  }, 60000);

  // Log status every 5 minutes
  setInterval(async () => {
    try {
      const status = await getSwarmStatus();
      console.log('[Coordinator] Swarm status:', JSON.stringify(status, null, 2));
    } catch (error) {
      console.error('[Coordinator] Status check error:', error);
    }
  }, 300000);

  console.log('[Coordinator] Swarm coordinator started');
}

// Export worker runners for easy import
export { runClassifierWorker } from './classifier-worker.js';
export { runExtractionWorker } from './extraction-worker.js';
export { runVisionWorker } from './vision-worker.js';
export { runEmbeddingWorker } from './embedding-worker.js';
export { runSynthesizerWorker } from './synthesizer-worker.js';
