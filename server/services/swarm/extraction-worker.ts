/**
 * Extraction Worker - Extracts text and structured data from documents
 * Handles PDF, DOCX, TXT, and other text-based formats with chunking support
 */

import db, { swarmDB } from '../db.js';
import { analyzeDocument } from '../llm.js';
import mammoth from 'mammoth';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const pdf = require('pdf-parse');

export interface ExtractionResult {
  text: string;
  chunks: string[];
  metadata: Record<string, any>;
  analysis?: any;
}

async function extractTextFromBuffer(buffer: Buffer, mimeType: string): Promise<string> {
  try {
    if (mimeType === 'application/pdf') {
      const data = await pdf(buffer);
      return data.text;
    } else if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      const result = await mammoth.extractRawText({ buffer });
      return result.value;
    } else if (mimeType.startsWith('text/') || mimeType === 'application/json') {
      return buffer.toString('utf-8');
    }
  } catch (e) {
    console.error(`Error extracting text from ${mimeType}:`, e);
  }
  return '';
}

function chunkText(text: string, maxChunkSize: number = 40000, overlap: number = 2000): string[] {
  if (text.length <= maxChunkSize) {
    return [text];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = start + maxChunkSize;
    
    // Try to break at sentence boundary
    if (end < text.length) {
      const lastPeriod = text.lastIndexOf('.', end);
      const lastNewline = text.lastIndexOf('\n', end);
      const breakPoint = Math.max(lastPeriod, lastNewline);
      
      if (breakPoint > start + maxChunkSize / 2) {
        end = breakPoint + 1;
      }
    }

    chunks.push(text.substring(start, Math.min(end, text.length)));
    start = end - overlap;
    
    if (start >= text.length) break;
  }

  return chunks;
}

export async function extractDocument(
  fileId: string,
  strategy: 'text' | 'structured' | 'image-analysis' | 'hybrid',
  documentType?: string
): Promise<ExtractionResult> {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId) as any;
  if (!file || !file.originalContent) {
    throw new Error(`File ${fileId} not found or has no content`);
  }

  const buffer = Buffer.from(file.originalContent);
  const mimeType = file.mimeType;

  // Extract text based on strategy
  let text = '';
  
  if (strategy === 'text' || strategy === 'hybrid') {
    text = await extractTextFromBuffer(buffer, mimeType);
  } else if (strategy === 'structured') {
    // For structured documents, try to parse as JSON or extract tables
    if (mimeType === 'application/json') {
      text = buffer.toString('utf-8');
    } else {
      text = await extractTextFromBuffer(buffer, mimeType);
    }
  }

  // Chunk the text for parallel processing
  const chunks = chunkText(text);

  return {
    text,
    chunks,
    metadata: {
      fileName: file.name,
      mimeType,
      size: buffer.length,
      chunkCount: chunks.length,
      strategy,
      documentType
    },
    analysis: null
  };
}

export async function processExtractionTask(taskId: string, workerId: string) {
  try {
    const task = db.prepare('SELECT * FROM swarm_tasks WHERE id = ?').get(taskId) as any;
    if (!task) throw new Error(`Task ${taskId} not found`);

    swarmDB.updateProgress(taskId, 10);

    const payload = JSON.parse(task.payload || '{}');
    const strategy = payload.strategy || 'text';
    const documentType = payload.documentType;

    // Extract text and create chunks
    const extraction = await extractDocument(task.fileId, strategy, documentType);

    swarmDB.updateProgress(taskId, 50);

    // If single chunk, analyze immediately
    if (extraction.chunks.length <= 1) {
      swarmDB.updateProgress(taskId, 70);
      
      const file = db.prepare('SELECT * FROM files WHERE id = ?').get(task.fileId) as any;
      const userSettings = db.prepare('SELECT * FROM settings WHERE uid = ?').get('local-user') as any;
      
      const buffer = Buffer.from(file.originalContent);
      const analysis = await analyzeDocument(
        buffer,
        file.mimeType,
        file.name,
        userSettings
      );

      swarmDB.completeTask(taskId, {
        ...extraction,
        analysis,
        totalChunks: 1,
        processedChunks: 1
      });

      console.log(`[ExtractionWorker] Completed single-chunk extraction for ${file.name}`);
      return { success: true, extraction, analysis };
    }

    // Multiple chunks - create sub-tasks for each chunk
    swarmDB.updateProgress(taskId, 80);

    const chunkTaskIds: string[] = [];
    for (let i = 0; i < extraction.chunks.length; i++) {
      const chunkTaskId = `chunk-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      swarmDB.createTask({
        id: chunkTaskId,
        type: 'embed', // Will be processed by embedding worker
        parentId: taskId,
        fileId: task.fileId,
        caseId: task.caseId,
        chunkIndex: i,
        totalChunks: extraction.chunks.length,
        payload: {
          chunkText: extraction.chunks[i],
          strategy,
          documentType
        },
        priority: task.priority
      });
      chunkTaskIds.push(chunkTaskId);
    }

    swarmDB.completeTask(taskId, {
      ...extraction,
      totalChunks: extraction.chunks.length,
      chunkTasks: chunkTaskIds
    });

    console.log(`[ExtractionWorker] Created ${extraction.chunks.length} chunk tasks for file ${task.fileId}`);
    return { success: true, extraction, chunkTasks: chunkTaskIds };
  } catch (error: any) {
    console.error(`[ExtractionWorker] Error processing task ${taskId}:`, error);
    swarmDB.failTask(taskId, error.message);
    return { success: false, error: error.message };
  }
}

export async function registerExtractionWorker(workerId: string) {
  swarmDB.registerWorker(workerId, 'extractor');
  console.log(`[ExtractionWorker] Registered worker ${workerId}`);

  setInterval(() => {
    swarmDB.updateHeartbeat(workerId, 'idle');
  }, 10000);
}

export async function runExtractionWorker(workerId: string) {
  registerExtractionWorker(workerId);
  console.log(`[ExtractionWorker] Starting worker loop for ${workerId}`);

  while (true) {
    try {
      const task = swarmDB.getNextTask('extract');
      
      if (task) {
        const claimed = swarmDB.claimTask(task.id, workerId);
        if (claimed) {
          console.log(`[ExtractionWorker] Processing task ${task.id}`);
          await processExtractionTask(task.id, workerId);
        }
      } else {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error(`[ExtractionWorker] Error in worker loop:`, error);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
}
