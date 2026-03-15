/**
 * Swarm Module - Parallel Document Processing System
 * 
 * Coordinates specialized workers for:
 * - Classification: Routes documents to optimal processing pipelines
 * - Extraction: Text extraction from PDF, DOCX, TXT formats
 * - Vision: OCR and image analysis for scanned documents
 * - Embedding: Vector embedding generation with rate limiting
 * - Synthesis: Merges chunk results into final knowledge graph entries
 */

export {
  queueFileForProcessing,
  processFileBatch,
  getProcessingProgress,
  cleanupStaleTasks,
  getSwarmStatus,
  startCoordinator,
  runClassifierWorker,
  runExtractionWorker,
  runVisionWorker,
  runEmbeddingWorker,
  runSynthesizerWorker
} from './coordinator.js';

export {
  classifyDocument,
  processClassificationTask,
  registerClassifierWorker,
  runClassifierWorker
} from './classifier-worker.js';

export {
  extractDocument,
  processExtractionTask,
  registerExtractionWorker,
  runExtractionWorker
} from './extraction-worker.js';

export {
  analyzeImage,
  processVisionTask,
  registerVisionWorker,
  runVisionWorker
} from './vision-worker.js';

export {
  generateChunkEmbedding,
  processEmbeddingTask,
  registerEmbeddingWorker,
  runEmbeddingWorker
} from './embedding-worker.js';

export {
  synthesizeDocument,
  processSynthesisTask,
  registerSynthesizerWorker,
  runSynthesizerWorker
} from './synthesizer-worker.js';

export type {
  ClassificationResult,
  ExtractionResult,
  VisionResult,
  EmbeddingResult,
  SynthesisResult,
  ProcessingOptions
} from './coordinator.js';
