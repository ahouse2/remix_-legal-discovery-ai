/**
 * Chunking Agent - Intelligently splits documents into optimal chunks for parallel processing
 * Uses semantic boundaries (sections, paragraphs) instead of arbitrary character limits
 */
import db, { swarmDB } from '../../db.js';

export interface ChunkStrategy {
  method: 'fixed-size' | 'semantic' | 'section-based' | 'paragraph-based';
  targetChunkSize: number; // characters
  overlap: number; // characters
  respectBoundaries: boolean;
}

interface ChunkBoundary {
  position: number;
  confidence: number; // 0-1, how confident we are this is a good break point
  type: 'section' | 'paragraph' | 'sentence' | 'forced';
}

export function determineChunkStrategy(documentType: string, complexity: string, textLength: number): ChunkStrategy {
  // Legal briefs and contracts: section-based chunking
  if (documentType === 'legal-brief' || documentType === 'contract') {
    return {
      method: 'section-based',
      targetChunkSize: 30000,
      overlap: 1000,
      respectBoundaries: true
    };
  }

  // Court orders: paragraph-based (usually short anyway)
  if (documentType === 'court-order') {
    return {
      method: 'paragraph-based',
      targetChunkSize: 20000,
      overlap: 500,
      respectBoundaries: true
    };
  }

  // Complex documents: smaller chunks with more overlap
  if (complexity === 'complex') {
    return {
      method: 'semantic',
      targetChunkSize: 25000,
      overlap: 2000,
      respectBoundaries: true
    };
  }

  // Simple documents: fixed size is fine
  return {
    method: 'fixed-size',
    targetChunkSize: 40000,
    overlap: 1000,
    respectBoundaries: false
  };
}

function findChunkBoundaries(text: string, strategy: ChunkStrategy): ChunkBoundary[] {
  const boundaries: ChunkBoundary[] = [];

  if (strategy.method === 'section-based') {
    // Find section headers (Roman numerals, capitalized titles, etc.)
    const sectionPatterns = [
      /^(\b(I{1,3}|IV|VI{0,3}|IX)\b\.?\s+[A-Z])/gm,  // Roman numerals
      /^(\bARTICLE\b|\bSECTION\b|\bPART\b)/gim,       // Article/Section/Part
      /^(\b\d+\.\d*\s+[A-Z])/gm,                      // Numbered sections like "1. Introduction"
      /^={3,}/gm,                                      // Horizontal lines
    ];

    for (const pattern of sectionPatterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        boundaries.push({
          position: match.index,
          confidence: 0.95,
          type: 'section'
        });
      }
    }
  }

  if (strategy.method === 'paragraph-based' || strategy.method === 'semantic') {
    // Find paragraph breaks
    const paragraphPattern = /\n\s*\n/g;
    let match;
    while ((match = paragraphPattern.exec(text)) !== null) {
      boundaries.push({
        position: match.index,
        confidence: 0.8,
        type: 'paragraph'
      });
    }
  }

  // Always include sentence boundaries as fallback
  const sentencePattern = /(?<=[.!?])\s+/g;
  while ((match = sentencePattern.exec(text)) !== null) {
    boundaries.push({
      position: match.index,
      confidence: 0.6,
      type: 'sentence'
    });
  }

  // Sort by position
  boundaries.sort((a, b) => a.position - b.position);

  return boundaries;
}

export function createSmartChunks(
  text: string,
  strategy: ChunkStrategy
): Array<{ text: string; startOffset: number; endOffset: number }> {
  const chunks: Array<{ text: string; startOffset: number; endOffset: number }> = [];
  
  // If text is small enough, return as single chunk
  if (text.length <= strategy.targetChunkSize * 0.8) {
    return [{ text, startOffset: 0, endOffset: text.length }];
  }

  const boundaries = findChunkBoundaries(text, strategy);
  
  let currentPosition = 0;
  let chunkIndex = 0;

  while (currentPosition < text.length) {
    const chunkStart = currentPosition;
    let chunkEnd = Math.min(currentPosition + strategy.targetChunkSize, text.length);

    // Try to find a good boundary within the target range
    if (strategy.respectBoundaries && chunkEnd < text.length) {
      // Look for the best boundary in the second half of the chunk
      const searchStart = chunkStart + strategy.targetChunkSize / 2;
      const searchEnd = Math.min(chunkStart + strategy.targetChunkSize + strategy.overlap, text.length);

      const relevantBoundaries = boundaries.filter(
        b => b.position >= searchStart && b.position <= searchEnd
      );

      if (relevantBoundaries.length > 0) {
        // Use the highest confidence boundary
        const bestBoundary = relevantBoundaries.reduce((best, current) =>
          current.confidence > best.confidence ? current : best
        );
        chunkEnd = bestBoundary.position + 1;
      }
    }

    // Extract chunk text
    let chunkText = text.substring(chunkStart, chunkEnd);

    // Add overlap from next chunk (if not last chunk)
    if (chunkEnd < text.length && strategy.overlap > 0) {
      const overlapEnd = Math.min(chunkEnd + strategy.overlap, text.length);
      
      // Try to extend to a natural boundary
      if (strategy.respectBoundaries) {
        const nextBoundary = boundaries.find(b => 
          b.position > chunkEnd && b.position <= overlapEnd
        );
        if (nextBoundary) {
          chunkEnd = nextBoundary.position + 1;
          chunkText = text.substring(chunkStart, chunkEnd);
        } else {
          chunkText += '\n...' + text.substring(chunkEnd, overlapEnd);
        }
      } else {
        chunkText += '\n...' + text.substring(chunkEnd, overlapEnd);
      }
    }

    chunks.push({
      text: chunkText.trim(),
      startOffset: chunkStart,
      endOffset: chunkEnd
    });

    currentPosition = chunkEnd - strategy.overlap;
    chunkIndex++;

    // Safety check to prevent infinite loops
    if (chunkIndex > 1000) {
      console.warn('[ChunkingAgent] Hit maximum chunk limit');
      break;
    }
  }

  return chunks;
}

export async function processChunkingTask(taskId: string, workerId: string) {
  try {
    const task = db.prepare('SELECT * FROM swarm_tasks WHERE id = ?').get(taskId) as any;
    if (!task) throw new Error(`Task ${taskId} not found`);

    swarmDB.updateProgress(taskId, 10);

    const file = db.prepare('SELECT * FROM files WHERE id = ?').get(task.fileId) as any;
    if (!file || !file.originalContent) {
      throw new Error(`File ${task.fileId} not found`);
    }

    const buffer = Buffer.from(file.originalContent);
    const text = buffer.toString('utf-8');

    // Get document metadata if available
    const metadata = file.metadata ? JSON.parse(file.metadata) : {};
    const documentType = metadata.documentType || 'other';
    const complexity = metadata.complexity || 'simple';

    // Determine optimal chunking strategy
    const strategy = determineChunkStrategy(documentType, complexity, text.length);

    swarmDB.updateProgress(taskId, 40);

    // Create smart chunks
    const chunks = createSmartChunks(text, strategy);

    swarmDB.updateProgress(taskId, 70);

    // Create extraction tasks for each chunk
    const chunkTaskIds: string[] = [];
    const parentId = task.parentId || taskId;

    for (let i = 0; i < chunks.length; i++) {
      const chunkTaskId = `chunk-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      
      swarmDB.createTask({
        id: chunkTaskId,
        type: 'extraction',
        parentId,
        fileId: task.fileId,
        caseId: task.caseId,
        chunkIndex: i,
        totalChunks: chunks.length,
        payload: {
          chunkText: chunks[i].text,
          startOffset: chunks[i].startOffset,
          endOffset: chunks[i].endOffset,
          strategy: strategy.method,
          documentType,
          complexity
        },
        priority: task.priority || 3
      });

      chunkTaskIds.push(chunkTaskId);
    }

    swarmDB.completeTask(taskId, {
      totalChunks: chunks.length,
      chunkTasks: chunkTaskIds,
      strategy: strategy.method
    });

    console.log(`[ChunkingAgent] Created ${chunks.length} chunks for file ${task.fileId} using ${strategy.method} method`);
    return { success: true, chunks: chunks.length, chunkTasks: chunkTaskIds };
  } catch (error: any) {
    console.error(`[ChunkingAgent] Error:`, error);
    swarmDB.failTask(taskId, error.message);
    return { success: false, error: error.message };
  }
}

export async function runChunkingWorker(workerId: string) {
  swarmDB.registerWorker(workerId, 'chunker');
  console.log(`[ChunkingAgent] Registered worker ${workerId}`);

  setInterval(() => {
    swarmDB.updateHeartbeat(workerId, 'idle');
  }, 10000);

  while (true) {
    try {
      const task = swarmDB.getNextTask('chunk');
      
      if (task) {
        const claimed = swarmDB.claimTask(task.id, workerId);
        if (claimed) {
          await processChunkingTask(task.id, workerId);
        }
      } else {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error(`[ChunkingAgent] Worker error:`, error);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
}
