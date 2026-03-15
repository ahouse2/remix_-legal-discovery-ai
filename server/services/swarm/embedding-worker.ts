/**
 * Embedding Worker - Generates vector embeddings for document chunks
 * Handles rate limiting, batching, and multiple embedding providers
 */

import db, { swarmDB } from '../db.js';
import { Ollama } from 'ollama';

const ollama = new Ollama({ host: process.env.OLLAMA_BASE_URL || 'http://localhost:11434' });
const ollamaEmbeddingModel = process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text';

const openRouterApiKey = process.env.OPENROUTER_API_KEY;
const geminiApiKey = process.env.GEMINI_API_KEY;

export interface EmbeddingResult {
  embedding: number[];
  model: string;
  dimensions: number;
  chunkIndex: number;
  metadata: Record<string, any>;
}

async function generateEmbeddingWithOllama(text: string): Promise<number[]> {
  try {
    const result = await ollama.embeddings({
      model: ollamaEmbeddingModel,
      prompt: text
    });
    return result.embedding;
  } catch (error: any) {
    console.error('Ollama embedding generation failed:', error);
    throw error;
  }
}

async function generateEmbeddingWithOpenRouter(text: string): Promise<number[]> {
  if (!openRouterApiKey) {
    throw new Error('OpenRouter API Key required');
  }

  try {
    const response = await fetch('https://openrouter.ai/api/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openRouterApiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
        'X-Title': 'Legal Discovery App'
      },
      body: JSON.stringify({
        model: 'nomic-ai/nomic-embed-text-v1.5',
        input: text
      })
    });

    const data = await response.json();
    if (data.error) {
      throw new Error(`OpenRouter Embedding Error: ${data.error.message}`);
    }

    return data.data?.[0]?.embedding || [];
  } catch (error: any) {
    console.error('OpenRouter embedding failed:', error);
    throw error;
  }
}

async function generateEmbeddingWithGemini(text: string): Promise<number[]> {
  if (!geminiApiKey) {
    throw new Error('Gemini API Key required');
  }

  try {
    const ai = new GoogleGenAI({ apiKey: geminiApiKey });
    const result = await ai.models.embedContent({
      model: 'text-embedding-004',
      contents: { parts: [{ text }] }
    });

    return result.embeddings?.[0]?.values || [];
  } catch (error: any) {
    console.error('Gemini embedding failed:', error);
    throw error;
  }
}

// Import GoogleGenAI dynamically to avoid issues when not used
let GoogleGenAI: any = null;
async function getGoogleGenAI() {
  if (!GoogleGenAI) {
    const module = await import('@google/genai');
    GoogleGenAI = module.GoogleGenAI;
  }
  return GoogleGenAI;
}

async function generateEmbedding(
  text: string,
  provider: 'ollama' | 'openrouter' | 'gemini' = 'ollama'
): Promise<{ embedding: number[]; model: string }> {
  // Check rate limits before making request
  const rateLimit = swarmDB.checkRateLimit(provider);
  if (!rateLimit.allowed) {
    const waitTime = rateLimit.retryAfter || 60;
    console.log(`[EmbeddingWorker] Rate limited by ${provider}, waiting ${waitTime}s`);
    await new Promise(resolve => setTimeout(resolve, Math.min(waitTime * 1000, 60000)));
  }

  let embedding: number[];
  let model: string;

  try {
    if (provider === 'ollama') {
      embedding = await generateEmbeddingWithOllama(text);
      model = ollamaEmbeddingModel;
    } else if (provider === 'openrouter') {
      embedding = await generateEmbeddingWithOpenRouter(text);
      model = 'nomic-embed-text-v1.5';
    } else if (provider === 'gemini') {
      const GenAI = await getGoogleGenAI();
      const ai = new GenAI({ apiKey: geminiApiKey });
      const result = await ai.models.embedContent({
        model: 'text-embedding-004',
        contents: { parts: [{ text }] }
      });
      embedding = result.embeddings?.[0]?.values || [];
      model = 'text-embedding-004';
    } else {
      throw new Error(`Unknown embedding provider: ${provider}`);
    }

    // Update rate limit tracking (successful request)
    swarmDB.updateRateLimit(provider, 100); // Simplified - would parse actual headers in production

    return { embedding, model };
  } catch (error: any) {
    // Update rate limit tracking (failed request)
    swarmDB.updateRateLimit(provider, 0, undefined, new Date(Date.now() + 60000), 60);
    throw error;
  }
}

export async function generateChunkEmbedding(
  chunkText: string,
  fileId: string,
  chunkIndex: number,
  provider?: string
): Promise<EmbeddingResult> {
  // Determine best provider
  const selectedProvider = provider || 
    (openRouterApiKey ? 'openrouter' : 
     geminiApiKey ? 'gemini' : 'ollama');

  console.log(`[EmbeddingWorker] Generating embedding using ${selectedProvider} for chunk ${chunkIndex}`);

  const { embedding, model } = await generateEmbedding(chunkText, selectedProvider as any);

  return {
    embedding,
    model,
    dimensions: embedding.length,
    chunkIndex,
    metadata: {
      provider: selectedProvider,
      textLength: chunkText.length,
      generatedAt: new Date().toISOString()
    }
  };
}

export async function processEmbeddingTask(taskId: string, workerId: string) {
  try {
    const task = db.prepare('SELECT * FROM swarm_tasks WHERE id = ?').get(taskId) as any;
    if (!task) throw new Error(`Task ${taskId} not found`);

    swarmDB.updateProgress(taskId, 10);

    const payload = JSON.parse(task.payload || '{}');
    const chunkText = payload.chunkText;
    const strategy = payload.strategy || 'text';
    const documentType = payload.documentType;

    if (!chunkText) {
      throw new Error('No chunk text provided for embedding');
    }

    swarmDB.updateProgress(taskId, 30);

    // Generate embedding
    const embeddingResult = await generateChunkEmbedding(
      chunkText,
      task.fileId,
      task.chunkIndex || 0
    );

    swarmDB.updateProgress(taskId, 80);

    // Get user settings for final analysis
    const userSettings = db.prepare('SELECT * FROM settings WHERE uid = ?').get('local-user') as any;

    // For single-chunk documents, perform full analysis here
    if (task.totalChunks <= 1) {
      const file = db.prepare('SELECT * FROM files WHERE id = ?').get(task.fileId) as any;
      const buffer = Buffer.from(file.originalContent);
      
      const { analyzeDocument } = await import('../llm.js');
      const analysis = await analyzeDocument(
        buffer,
        file.mimeType,
        file.name,
        userSettings
      );

      swarmDB.completeTask(taskId, {
        ...embeddingResult,
        analysis,
        mergedResult: true
      });

      console.log(`[EmbeddingWorker] Completed embedding + analysis for file ${file.name}`);
      return { success: true, embeddingResult, analysis };
    }

    // Multi-chunk document - just store embedding
    swarmDB.completeTask(taskId, {
      ...embeddingResult,
      strategy,
      documentType
    });

    console.log(`[EmbeddingWorker] Completed embedding for chunk ${task.chunkIndex}/${task.totalChunks}`);
    return { success: true, embeddingResult };
  } catch (error: any) {
    console.error(`[EmbeddingWorker] Error processing task ${taskId}:`, error);
    swarmDB.failTask(taskId, error.message);
    return { success: false, error: error.message };
  }
}

export async function registerEmbeddingWorker(workerId: string) {
  swarmDB.registerWorker(workerId, 'embedding');
  console.log(`[EmbeddingWorker] Registered worker ${workerId}`);

  setInterval(() => {
    swarmDB.updateHeartbeat(workerId, 'idle');
  }, 10000);
}

export async function runEmbeddingWorker(workerId: string) {
  registerEmbeddingWorker(workerId);
  console.log(`[EmbeddingWorker] Starting worker loop for ${workerId}`);

  while (true) {
    try {
      const task = swarmDB.getNextTask('embed');
      
      if (task) {
        const claimed = swarmDB.claimTask(task.id, workerId);
        if (claimed) {
          console.log(`[EmbeddingWorker] Processing task ${task.id} (chunk ${task.chunkIndex}/${task.totalChunks})`);
          await processEmbeddingTask(task.id, workerId);
        }
      } else {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error(`[EmbeddingWorker] Error in worker loop:`, error);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
}
