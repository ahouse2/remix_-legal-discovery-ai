/**
 * Swarm Agents Index
 * Specialized agents for parallel document ingestion and processing
 */

// Classifier Agent - Routes documents to optimal processing strategy
export { runClassifierWorker, processClassificationTask } from './classifier-agent.js';
export type { DocumentClassification } from './classifier-agent.js';

// Chunking Agent - Intelligent document splitting
export { runChunkingWorker, processChunkingTask } from './chunking-agent.js';
export type { ChunkStrategy } from './chunking-agent.js';

// Embedding Agent - Parallel vector generation
export { runEmbeddingWorker, processEmbeddingTask } from './embedding-agent.js';
export type { EmbeddingResult } from './embedding-agent.js';

// Entity Extraction Agent - Legal entity/relationship extraction
export { runEntityExtractionWorker, processEntityExtractionTask } from './entity-extraction-agent.js';
export type { ExtractedData } from './entity-extraction-agent.js';
