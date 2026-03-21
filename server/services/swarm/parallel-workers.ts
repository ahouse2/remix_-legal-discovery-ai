import db from '../db.js';
import { analyzeDocument, AnalysisResult } from '../llm.js';
import { v4 as uuidv4 } from 'uuid';
import { runClassifierWorker } from './agents/classifier-agent.js';
import { runChunkingWorker } from './agents/chunking-agent.js';
import { runEmbeddingWorker } from './agents/embedding-agent.js';
import { runEntityExtractionWorker } from './agents/entity-extraction-agent.js';

interface WorkerConfig {
  id: string;
  type: 'classifier' | 'chunker' | 'extractor' | 'embedder' | 'entity-extractor';
  active: boolean;
  currentTaskId?: string;
  tasksCompleted: number;
  lastActiveAt?: Date;
}

const workers: Map<string, WorkerConfig> = new Map();
const MAX_CONCURRENT_WORKERS = parseInt(process.env.MAX_CONCURRENT_WORKERS || '5');
let workerPoolActive = false;

/**
 * Claim a task from the queue for a specific worker type
 */
async function claimTask(type: string, workerId: string): Promise<any> {
  const now = new Date().toISOString();
  
  const taskTypeMap: Record<string, string> = {
    'classifier': 'classify',
    'chunker': 'chunk',
    'extractor': 'extraction',
    'embedder': 'embed',
    'entity-extractor': 'extract-entities'
  };
  
  const actualTaskType = taskTypeMap[type] || type;
  
  const stmt = db.prepare(`
    UPDATE swarm_tasks 
    SET status = 'processing', claimedBy = ?, claimedAt = ?, updatedAt = ?
    WHERE id = (
      SELECT id FROM swarm_tasks 
      WHERE status = 'pending' AND type = ?
      ORDER BY 
        CASE priority 
          WHEN 1 THEN 0 
          WHEN 2 THEN 1 
          WHEN 3 THEN 2 
          ELSE 3 
        END ASC,
        createdAt ASC
      LIMIT 1
    )
    RETURNING *
  `);
  
  return stmt.get(workerId, now, now, actualTaskType);
}

/**
 * Update task with result
 */
async function updateTaskResult(taskId: string, result: any, status: 'completed' | 'failed', error?: string) {
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE swarm_tasks 
    SET status = ?, result = ?, errorMessage = ?, completedAt = ?, updatedAt = ?
    WHERE id = ?
  `).run(status, JSON.stringify(result), error || null, now, now, taskId);
}

/**
 * Process a single extraction task
 */
async function processExtractionTask(task: any, workerId: string) {
  try {
    const fileId = task.fileId;
    const fileRecord = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId) as any;
    
    if (!fileRecord || !fileRecord.originalContent) {
      console.warn(`[${workerId}] ⚠️ File content not found for ${fileId}. Marking task as failed.`);
      await updateTaskResult(task.id, { error: 'File content missing' }, 'failed', 'File content not found in database');
      return;
    }
    
    const buffer = Buffer.from(fileRecord.originalContent);
    const mimeType = fileRecord.mimeType;
    const name = fileRecord.name;
    
    const userSettingsDoc = db.prepare('SELECT * FROM settings WHERE uid = ?').get('local-user') as any;
    const userSettings = userSettingsDoc || {};
    
    console.log(`[${workerId}] Processing extraction for: ${name}`);
    
    const analysis = await analyzeDocument(buffer, mimeType, name, userSettings);
    
    const result = {
      fileId,
      analysis,
      chunkIndex: task.chunkIndex,
      totalChunks: task.totalChunks
    };
    
    await updateTaskResult(task.id, result, 'completed');
    
    const worker = workers.get(workerId);
    if (worker) {
      worker.tasksCompleted++;
      worker.lastActiveAt = new Date();
      worker.currentTaskId = undefined;
    }
    
    console.log(`[${workerId}] ✅ Completed extraction task ${task.id}`);
  } catch (error: any) {
    console.error(`[${workerId}] ❌ Extraction failed:`, error.message);
    await updateTaskResult(task.id, { error: error.message }, 'failed', error.stack);
    const worker = workers.get(workerId);
    if (worker) worker.currentTaskId = undefined;
  }
}

async function runExtractionWorker(workerId: string) {
  const task = await claimTask('extractor', workerId);
  if (!task) return;
  
  const worker = workers.get(workerId);
  if (worker) worker.currentTaskId = task.id;
  
  await processExtractionTask(task, workerId);
}

// Fallback task runners for other types (integrated into their agents later)
const taskTypeRunners: Record<string, (workerId: string) => Promise<void>> = {
  'extractor': runExtractionWorker,
  'classifier': async (id) => { await runClassifierWorker(id).catch(e => console.error(e)) },
  'chunker': async (id) => { await runChunkingWorker(id).catch(e => console.error(e)) },
  'embedder': async (id) => { await runEmbeddingWorker(id).catch(e => console.error(e)) },
  'entity-extractor': async (id) => { await runEntityExtractionWorker(id).catch(e => console.error(e)) }
};

function initializeWorkerPool(size: number = MAX_CONCURRENT_WORKERS) {
  if (workers.size > 0) return;
  console.log(`🔧 Initializing multi-agent swarm with ${size} workers...`);
  const specializations = ['classifier', 'chunker', 'extractor', 'embedder', 'entity-extractor'];
  
  for (const spec of specializations) {
    const count = spec === 'extractor' ? Math.ceil(size / 2) : 1; // Prioritize extraction
    for (let i = 0; i < count; i++) {
      const workerId = `${spec}-worker-${i + 1}`;
      workers.set(workerId, { id: workerId, type: spec as any, active: true, tasksCompleted: 0 });
    }
  }
}

export async function startParallelWorkers() {
  if (workerPoolActive) return;
  workerPoolActive = true;
  initializeWorkerPool();
  console.log('🚀 Starting multi-agent swarm loops...\n');
  
  workers.forEach((worker, workerId) => {
    (async () => {
      while (workerPoolActive && worker.active) {
        try {
          const runner = taskTypeRunners[worker.type];
          if (runner) {
            await runner(workerId);
          }
        } catch (error: any) {
          console.error(`[${workerId}] Critical loop error:`, error.message);
        }
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    })();
  });
}

export function stopParallelWorkers() {
  workerPoolActive = false;
  workers.forEach(w => w.active = false);
  console.log('⏹️ Swarm stop signaled.');
}

export function getWorkerPoolStatus() {
  const workerList = Array.from(workers.values()).map(w => ({
    id: w.id,
    type: w.type,
    active: w.active,
    busy: !!w.currentTaskId,
    currentTaskId: w.currentTaskId,
    tasksCompleted: w.tasksCompleted
  }));
  
  return {
    active: workerPoolActive,
    totalWorkers: workers.size,
    busyWorkers: workerList.filter(w => w.busy).length,
    totalTasksCompleted: workerList.reduce((sum, w) => sum + w.tasksCompleted, 0),
    workers: workerList
  };
}

export async function queueFilesForProcessing(files: any[], uid: string = 'local-user') {
  const parentId = uuidv4();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO swarm_tasks (id, type, parentId, fileId, payload, status, createdAt, updatedAt)
    VALUES (?, 'extraction', ?, ?, ?, 'pending', ?, ?)
  `);
  
  const insert = db.transaction((list) => {
    for (const f of list) {
      stmt.run(uuidv4(), parentId, f.id, JSON.stringify(f), now, now);
    }
  });
  
  insert(files);
  return { queued: files.length, parentId };
}

export function getBatchProgress(parentId: string) {
  const stats = db.prepare(`
    SELECT status, COUNT(*) as count FROM swarm_tasks WHERE parentId = ? GROUP BY status
  `).all() as any[];
  
  const result: any = { total: 0, completed: 0, failed: 0, processing: 0, pending: 0 };
  stats.forEach(s => {
    result.total += s.count;
    if (s.status === 'completed') result.completed = s.count;
    else if (s.status === 'failed') result.failed = s.count;
    else if (s.status === 'processing' || s.status === 'claimed') result.processing += s.count;
    else result.pending = s.count;
  });
  
  result.percentComplete = result.total > 0 ? Math.round((result.completed / result.total) * 100) : 0;
  return result;
}

export default {
  startParallelWorkers,
  stopParallelWorkers,
  getWorkerPoolStatus,
  queueFilesForProcessing,
  getBatchProgress
};
