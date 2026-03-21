import { db } from '../db';
import { getRedisCache } from '../cache/redis-cache';

export interface BatchConfig {
  batchSize: number;
  maxConcurrentBatches: number;
  retryAttempts: number;
  retryDelay: number;
  timeoutPerFile: number;
}

export interface BatchStats {
  totalFiles: number;
  processedFiles: number;
  failedFiles: number;
  currentBatch: number;
  totalBatches: number;
  averageProcessingTime: number;
  memoryUsage: number;
}

export interface BatchProgress {
  batchId: string;
  filesInBatch: number;
  completed: number;
  failed: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  startTime: number;
  endTime?: number;
}

class BatchProcessorService {
  private config: BatchConfig;
  private queue: Array<{ filePath: string; metadata: any }> = [];
  private activeBatches: Map<string, BatchProgress> = new Map();
  private stats: BatchStats = {
    totalFiles: 0,
    processedFiles: 0,
    failedFiles: 0,
    currentBatch: 0,
    totalBatches: 0,
    averageProcessingTime: 0,
    memoryUsage: 0,
  };
  private processingTimes: number[] = [];
  private isProcessing = false;
  private cache = getRedisCache();

  constructor(config?: Partial<BatchConfig>) {
    this.config = {
      batchSize: parseInt(process.env.BATCH_SIZE || '15', 10),
      maxConcurrentBatches: parseInt(process.env.MAX_CONCURRENT_BATCHES || '3', 10),
      retryAttempts: parseInt(process.env.BATCH_RETRY_ATTEMPTS || '3', 10),
      retryDelay: parseInt(process.env.BATCH_RETRY_DELAY || '1000', 10),
      timeoutPerFile: parseInt(process.env.BATCH_TIMEOUT_PER_FILE || '60000', 10),
      ...config,
    };
  }

  /**
   * Add files to the processing queue
   */
  async addToQueue(files: Array<{ filePath: string; metadata: any }>): Promise<string> {
    const batchId = `batch_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Add files to queue
    this.queue.push(...files);
    this.stats.totalFiles += files.length;
    this.stats.totalBatches = Math.ceil(this.queue.length / this.config.batchSize);
    
    // Initialize progress tracking
    this.activeBatches.set(batchId, {
      batchId,
      filesInBatch: files.length,
      completed: 0,
      failed: 0,
      status: 'pending',
      startTime: Date.now(),
    });

    // Cache the batch info
    await this.cache.set(`batch:${batchId}`, this.activeBatches.get(batchId), 3600);
    
    console.log(`[Batch] Added ${files.length} files to queue. Total queue size: ${this.queue.length}`);
    
    // Start processing if not already running
    if (!this.isProcessing) {
      this.processQueue().catch(console.error);
    }
    
    return batchId;
  }

  /**
   * Process the queue in batches
   */
  private async processQueue(): Promise<void> {
    if (this.isProcessing || this.queue.length === 0) {
      return;
    }

    this.isProcessing = true;
    console.log(`[Batch] Starting queue processing with ${this.queue.length} files`);

    try {
      while (this.queue.length > 0 && this.activeBatches.size < this.config.maxConcurrentBatches) {
        // Create next batch
        const batchFiles = this.queue.splice(0, this.config.batchSize);
        const batchId = `batch_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        const batchProgress: BatchProgress = {
          batchId,
          filesInBatch: batchFiles.length,
          completed: 0,
          failed: 0,
          status: 'processing',
          startTime: Date.now(),
        };
        
        this.activeBatches.set(batchId, batchProgress);
        this.stats.currentBatch++;
        
        console.log(`[Batch] Processing batch ${this.stats.currentBatch}/${this.stats.totalBatches} with ${batchFiles.length} files`);
        
        // Process batch without waiting (concurrent batches)
        this.processBatch(batchId, batchFiles).catch((error) => {
          console.error(`[Batch] Batch ${batchId} failed:`, error.message);
        });
      }

      // Wait for some batches to complete before creating more
      if (this.queue.length > 0) {
        await this.waitForAvailableSlot();
      }
    } catch (error: any) {
      console.error('[Batch] Queue processing error:', error.message);
    } finally {
      this.isProcessing = false;
      
      // Final stats
      this.updateMemoryUsage();
      console.log(`[Batch] Queue processing complete. Stats:`, this.getStats());
    }
  }

  /**
   * Process a single batch of files
   */
  private async processBatch(
    batchId: string,
    files: Array<{ filePath: string; metadata: any }>
  ): Promise<void> {
    const batch = this.activeBatches.get(batchId);
    if (!batch) return;

    const startTime = Date.now();
    const results: Array<{ filePath: string; success: boolean; error?: string }> = [];

    try {
      // Process files in parallel within the batch
      const promises = files.map(async (file) => {
        const fileStartTime = Date.now();
        
        try {
          // Create timeout promise
          const timeoutPromise = new Promise<void>((_, reject) => {
            setTimeout(() => reject(new Error(`Timeout after ${this.config.timeoutPerFile}ms`)), this.config.timeoutPerFile);
          });
          
          // Actual processing
          const processPromise = this.processSingleFile(file);
          
          // Race between processing and timeout
          await Promise.race([processPromise, timeoutPromise]);
          
          const processingTime = Date.now() - fileStartTime;
          this.processingTimes.push(processingTime);
          
          results.push({ filePath: file.filePath, success: true });
          batch.completed++;
          this.stats.processedFiles++;
          
          console.log(`[Batch] File processed: ${file.filePath} (${processingTime}ms)`);
        } catch (error: any) {
          // Retry logic
          let lastError = error;
          for (let attempt = 1; attempt <= this.config.retryAttempts; attempt++) {
            console.log(`[Batch] Retry ${attempt}/${this.config.retryAttempts} for ${file.filePath}`);
            await this.sleep(this.config.retryDelay * attempt); // Exponential backoff
            
            try {
              await this.processSingleFile(file);
              results.push({ filePath: file.filePath, success: true });
              batch.completed++;
              this.stats.processedFiles++;
              lastError = null;
              break;
            } catch (retryError: any) {
              lastError = retryError;
            }
          }
          
          // All retries failed
          if (lastError) {
            results.push({ filePath: file.filePath, success: false, error: lastError.message });
            batch.failed++;
            this.stats.failedFiles++;
            console.error(`[Batch] File failed after retries: ${file.filePath} - ${lastError.message}`);
          }
        }
      });

      // Wait for all files in batch to complete
      await Promise.allSettled(promises);
      
      // Update batch status
      batch.endTime = Date.now();
      batch.status = batch.failed > 0 ? 'failed' : 'completed';
      
      // Calculate average processing time
      const avgTime = this.processingTimes.reduce((a, b) => a + b, 0) / this.processingTimes.length;
      this.stats.averageProcessingTime = avgTime;
      
      console.log(`[Batch] Batch ${batchId} completed: ${batch.completed}/${batch.filesInBatch} successful (${batch.endTime - startTime}ms)`);
      
      // Remove from active batches
      this.activeBatches.delete(batchId);
      
      // Continue processing queue
      if (this.queue.length > 0 && !this.isProcessing) {
        this.processQueue().catch(console.error);
      }
    } catch (error: any) {
      console.error(`[Batch] Critical error in batch ${batchId}:`, error.message);
      batch.status = 'failed';
      batch.endTime = Date.now();
    }
  }

  /**
   * Process a single file (placeholder - integrate with actual file processing)
   */
  private async processSingleFile(file: { filePath: string; metadata: any }): Promise<void> {
    // This is where you'd integrate with the existing file processing pipeline
    // For now, simulate processing with a delay
    await this.sleep(100);
    
    // TODO: Integrate with actual file processing:
    // 1. Read file content
    // 2. Send to classifier agent
    // 3. Chunk if needed
    // 4. Extract entities
    // 5. Generate embeddings
    // 6. Update database and graph
  }

  /**
   * Wait for an available batch slot
   */
  private async waitForAvailableSlot(): Promise<void> {
    const checkInterval = 500;
    const maxWait = 30000; // 30 seconds
    const startTime = Date.now();
    
    while (this.activeBatches.size >= this.config.maxConcurrentBatches) {
      if (Date.now() - startTime > maxWait) {
        console.warn('[Batch] Timeout waiting for available slot');
        break;
      }
      await this.sleep(checkInterval);
    }
  }

  /**
   * Get current batch statistics
   */
  getStats(): BatchStats {
    this.updateMemoryUsage();
    return { ...this.stats };
  }

  /**
   * Get progress for a specific batch
   */
  async getBatchProgress(batchId: string): Promise<BatchProgress | null> {
    const cached = await this.cache.get<BatchProgress>(`batch:${batchId}`);
    if (cached) return cached;
    
    return this.activeBatches.get(batchId) || null;
  }

  /**
   * Get progress for all active batches
   */
  getAllBatchProgress(): BatchProgress[] {
    return Array.from(this.activeBatches.values());
  }

  /**
   * Cancel a batch
   */
  async cancelBatch(batchId: string): Promise<boolean> {
    const batch = this.activeBatches.get(batchId);
    if (!batch) {
      return false;
    }
    
    batch.status = 'failed';
    batch.endTime = Date.now();
    
    // Remove from active batches
    this.activeBatches.delete(batchId);
    await this.cache.delete(`batch:${batchId}`);
    
    console.log(`[Batch] Cancelled batch ${batchId}`);
    return true;
  }

  /**
   * Clear completed batches from tracking
   */
  cleanupCompletedBatches(): void {
    const now = Date.now();
    const maxAge = 3600000; // 1 hour
    
    for (const [batchId, batch] of this.activeBatches.entries()) {
      if (batch.status === 'completed' || batch.status === 'failed') {
        if (now - (batch.endTime || batch.startTime) > maxAge) {
          this.activeBatches.delete(batchId);
          console.log(`[Batch] Cleaned up old batch ${batchId}`);
        }
      }
    }
  }

  /**
   * Pause processing
   */
  pause(): void {
    this.isProcessing = true; // Prevents new processing
    console.log('[Batch] Processing paused');
  }

  /**
   * Resume processing
   */
  resume(): void {
    this.isProcessing = false;
    if (this.queue.length > 0) {
      this.processQueue().catch(console.error);
    }
    console.log('[Batch] Processing resumed');
  }

  /**
   * Update memory usage stats
   */
  private updateMemoryUsage(): void {
    if (typeof process !== 'undefined' && process.memoryUsage) {
      this.stats.memoryUsage = process.memoryUsage().heapUsed;
    }
  }

  /**
   * Sleep helper
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Drain the queue (for shutdown)
   */
  async drainQueue(): Promise<void> {
    console.log('[Batch] Draining queue...');
    this.pause();
    
    // Wait for all active batches to complete
    while (this.activeBatches.size > 0) {
      console.log(`[Batch] Waiting for ${this.activeBatches.size} batches to complete...`);
      await this.sleep(1000);
    }
    
    console.log(`[Batch] Queue drained. ${this.queue.length} files remaining unprocessed.`);
    this.queue = [];
  }
}

// Singleton instance
let batchProcessorInstance: BatchProcessorService | null = null;

export function getBatchProcessor(config?: Partial<BatchConfig>): BatchProcessorService {
  if (!batchProcessorInstance) {
    batchProcessorInstance = new BatchProcessorService(config);
  }
  return batchProcessorInstance;
}

export default BatchProcessorService;
