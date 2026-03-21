/**
 * Embedding Agent - Generates vector embeddings for document chunks in parallel
 * Optimized for batch processing with multiple embedding models
 */
import db, { swarmDB } from '../../db.js';
import { embedText } from '../../llm.js';

export interface EmbeddingResult {
  embedding: number[];
  dimensions: number;
  model: string;
  textLength: number;
  processingTimeMs: number;
}

const EMBEDDING_MODELS = {
  gemini: { name: 'text-embedding-004', dimensions: 768 },
  openrouter: { name: 'nomic-embed-text-v1.5', dimensions: 768 },
  ollama: { name: 'nomic-embed-text', dimensions: 768 }
};

export async function generateEmbedding(
  text: string,
  provider?: string
): Promise<EmbeddingResult> {
  const startTime = Date.now();
  const selectedProvider = provider || process.env.LLM_PROVIDER || 'gemini';
  
  try {
    const embedding = await embedText(text);
    
    return {
      embedding,
      dimensions: embedding.length,
      model: EMBEDDING_MODELS[selectedProvider as keyof typeof EMBEDDING_MODELS]?.name || 'unknown',
      textLength: text.length,
      processingTimeMs: Date.now() - startTime
    };
  } catch (error: any) {
    console.error('[EmbeddingAgent] Failed to generate embedding:', error.message);
    throw error;
  }
}

export async function generateBatchEmbeddings(
  texts: string[],
  concurrency: number = 5
): Promise<Array<{ index: number; result: EmbeddingResult | null; error?: string }>> {
  const results: Array<{ index: number; result: EmbeddingResult | null; error?: string }> = [];
  
  // Process in batches to avoid overwhelming the API
  for (let i = 0; i < texts.length; i += concurrency) {
    const batch = texts.slice(i, Math.min(i + concurrency, texts.length));
    
    const batchPromises = batch.map((text, idx) => 
      generateEmbedding(text)
        .then(result => ({ index: i + idx, result, error: null }))
        .catch(error => ({ index: i + idx, result: null, error: error.message }))
    );
    
    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);
    
    // Small delay between batches to respect rate limits
    if (i + concurrency < texts.length) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
  
  return results;
}

export async function processEmbeddingTask(taskId: string, workerId: string) {
  try {
    const task = db.prepare('SELECT * FROM swarm_tasks WHERE id = ?').get(taskId) as any;
    if (!task) throw new Error(`Task ${taskId} not found`);

    swarmDB.updateProgress(taskId, 10);

    const payload = JSON.parse(task.payload || '{}');
    const chunkText = payload.chunkText || payload.text;
    
    if (!chunkText) {
      throw new Error('No text provided for embedding');
    }

    // Generate embedding
    const embeddingResult = await generateEmbedding(chunkText);

    swarmDB.updateProgress(taskId, 80);

    // Store embedding in database
    const file = db.prepare('SELECT * FROM files WHERE id = ?').get(task.fileId) as any;
    const caseId = task.caseId || file?.caseId;

    // Insert into Neo4j with embedding
    const { getSession } = await import('../../neo4j.js');
    const session = getSession();

    try {
      // Create or update chunk node with embedding
      await session.run(
        `MERGE (c:Chunk {fileId: $fileId, chunkIndex: $chunkIndex})
         SET c.text = $text,
             c.embedding = $embedding,
             c.dimensions = $dimensions,
             c.model = $model,
             c.processedAt = datetime(),
             c.caseId = $caseId
         RETURN c`,
        {
          fileId: task.fileId,
          chunkIndex: task.chunkIndex || 0,
          text: chunkText,
          embedding: embeddingResult.embedding,
          dimensions: embeddingResult.dimensions,
          model: embeddingResult.model,
          caseId
        }
      );

      // If this is a complete document (single chunk), also create Document node
      if ((payload.totalChunks || 1) === 1) {
        const metadata = file?.metadata ? JSON.parse(file.metadata) : {};
        
        await session.run(
          `MERGE (d:Document {fileId: $fileId})
           SET d.name = $name,
               d.mimeType = $mimeType,
               d.size = $size,
               d.documentType = $documentType,
               d.complexity = $complexity,
               d.processedAt = datetime(),
               d.caseId = $caseId,
               d.totalChunks = 1
           RETURN d`,
          {
            fileId: task.fileId,
            name: file?.name || 'Unknown',
            mimeType: file?.mimeType || 'unknown',
            size: file?.size || 0,
            documentType: metadata.documentType || 'unknown',
            complexity: metadata.complexity || 'simple',
            caseId
          }
        );
      }

      swarmDB.updateProgress(taskId, 95);

      // Update file processed status
      db.prepare(`
        UPDATE files SET 
          processed = 1,
          embeddingGenerated = 1,
          lastProcessedAt = ?
        WHERE id = ?
      `).run(new Date().toISOString(), task.fileId);

      swarmDB.completeTask(taskId, {
        success: true,
        dimensions: embeddingResult.dimensions,
        processingTimeMs: embeddingResult.processingTimeMs
      });

      console.log(`[EmbeddingAgent] Generated embedding for chunk ${task.chunkIndex}/${payload.totalChunks || 1} of file ${task.fileId}`);
      return { success: true, embedding: embeddingResult };
    } finally {
      await session.close();
    }
  } catch (error: any) {
    console.error(`[EmbeddingAgent] Error:`, error);
    swarmDB.failTask(taskId, error.message);
    return { success: false, error: error.message };
  }
}

export async function runEmbeddingWorker(workerId: string) {
  swarmDB.registerWorker(workerId, 'embedder');
  console.log(`[EmbeddingAgent] Registered worker ${workerId}`);

  setInterval(() => {
    swarmDB.updateHeartbeat(workerId, 'idle');
  }, 10000);

  while (true) {
    try {
      const task = swarmDB.getNextTask('embed');
      
      if (task) {
        const claimed = swarmDB.claimTask(task.id, workerId);
        if (claimed) {
          await processEmbeddingTask(task.id, workerId);
        }
      } else {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error(`[EmbeddingAgent] Worker error:`, error);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
}
