import { Readable, Writable } from 'stream';
import fs from 'fs';
import path from 'path';

export interface StreamingConfig {
  chunkSize: number;
  highWaterMark: number;
  maxRetries: number;
  retryDelay: number;
}

export interface StreamProgress {
  fileId: string;
  fileName: string;
  totalBytes: number;
  uploadedBytes: number;
  percentComplete: number;
  chunksReceived: number;
  startTime: number;
  lastChunkTime: number;
  throughput: number; // bytes per second
}

export interface StreamMetadata {
  fileId: string;
  fileName: string;
  mimeType: string;
  totalSize: number;
  caseId: string;
  userId: string;
}

class StreamingUploadService {
  private config: StreamingConfig;
  private activeStreams: Map<string, StreamProgress> = new Map();
  private streamResolvers: Map<string, { resolve: () => void; reject: (error: Error) => void }> = new Map();
  private writeStreams: Map<string, fs.WriteStream> = new Map();

  constructor(config?: Partial<StreamingConfig>) {
    this.config = {
      chunkSize: parseInt(process.env.STREAM_CHUNK_SIZE || '65536', 10), // 64KB
      highWaterMark: parseInt(process.env.STREAM_HIGH_WATER_MARK || '16384', 10), // 16KB
      maxRetries: parseInt(process.env.STREAM_MAX_RETRIES || '3', 10),
      retryDelay: parseInt(process.env.STREAM_RETRY_DELAY || '1000', 10),
      ...config,
    };
  }

  /**
   * Initialize a new streaming upload
   */
  async initiateStream(metadata: StreamMetadata): Promise<{ fileId: string; uploadUrl: string }> {
    const fileId = `stream_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const uploadDir = './uploads/streaming';
    
    // Ensure directory exists
    await fs.promises.mkdir(uploadDir, { recursive: true });
    
    const filePath = path.join(uploadDir, `${fileId}_${metadata.fileName}`);
    
    // Create write stream
    const writeStream = fs.createWriteStream(filePath, {
      highWaterMark: this.config.highWaterMark,
    });
    
    this.writeStreams.set(fileId, writeStream);
    
    // Initialize progress tracking
    this.activeStreams.set(fileId, {
      fileId,
      fileName: metadata.fileName,
      totalBytes: metadata.totalSize,
      uploadedBytes: 0,
      percentComplete: 0,
      chunksReceived: 0,
      startTime: Date.now(),
      lastChunkTime: Date.now(),
      throughput: 0,
    });
    
    console.log(`[Stream] Initiated upload for ${metadata.fileName} (${this.formatBytes(metadata.totalSize)})`);
    
    return {
      fileId,
      uploadUrl: `/api/stream/upload/${fileId}`,
    };
  }

  /**
   * Process a chunk of data
   */
  async processChunk(
    fileId: string,
    chunk: Buffer,
    chunkIndex: number,
    isLastChunk: boolean = false
  ): Promise<StreamProgress> {
    const progress = this.activeStreams.get(fileId);
    if (!progress) {
      throw new Error(`Stream ${fileId} not found`);
    }
    
    const writeStream = this.writeStreams.get(fileId);
    if (!writeStream) {
      throw new Error(`Write stream ${fileId} not found`);
    }
    
    const chunkStartTime = Date.now();
    
    // Write chunk with retry logic
    await this.writeWithRetry(writeStream, chunk, fileId);
    
    // Update progress
    const chunkSize = chunk.length;
    progress.uploadedBytes += chunkSize;
    progress.chunksReceived++;
    progress.lastChunkTime = chunkStartTime;
    progress.percentComplete = (progress.uploadedBytes / progress.totalBytes) * 100;
    
    // Calculate throughput
    const elapsedSeconds = (Date.now() - progress.startTime) / 1000;
    progress.throughput = elapsedSeconds > 0 ? progress.uploadedBytes / elapsedSeconds : 0;
    
    console.log(
      `[Stream] Chunk ${chunkIndex} received (${this.formatBytes(chunkSize)}), ` +
      `Progress: ${progress.percentComplete.toFixed(1)}%, ` +
      `Throughput: ${this.formatBytes(progress.throughput)}/s`
    );
    
    // Handle last chunk
    if (isLastChunk) {
      await this.completeStream(fileId);
    }
    
    return { ...progress };
  }

  /**
   * Write chunk to disk with retry logic
   */
  private async writeWithRetry(
    stream: fs.WriteStream,
    chunk: Buffer,
    fileId: string
  ): Promise<void> {
    let lastError: Error | null = null;
    
    for (let attempt = 1; attempt <= this.config.maxRetries; attempt++) {
      try {
        await this.writeChunk(stream, chunk);
        return; // Success
      } catch (error: any) {
        lastError = error;
        console.warn(`[Stream] Chunk write failed (attempt ${attempt}/${this.config.maxRetries}):`, error.message);
        
        if (attempt < this.config.maxRetries) {
          await this.sleep(this.config.retryDelay * attempt);
        }
      }
    }
    
    // All retries failed
    throw new Error(`Failed to write chunk after ${this.config.maxRetries} attempts: ${lastError?.message}`);
  }

  /**
   * Write a single chunk to the stream
   */
  private writeChunk(stream: fs.WriteStream, chunk: Buffer): Promise<void> {
    return new Promise((resolve, reject) => {
      const canContinue = stream.write(chunk);
      
      if (canContinue) {
        resolve();
      } else {
        // Wait for drain event
        stream.once('drain', resolve);
        stream.once('error', reject);
      }
    });
  }

  /**
   * Complete the stream and close the file
   */
  async completeStream(fileId: string): Promise<StreamProgress> {
    const progress = this.activeStreams.get(fileId);
    const writeStream = this.writeStreams.get(fileId);
    
    if (!writeStream) {
      throw new Error(`Write stream ${fileId} not found`);
    }
    
    console.log(`[Stream] Completing upload for ${fileId}...`);
    
    // End the write stream
    await this.endStream(writeStream);
    
    // Clean up
    this.writeStreams.delete(fileId);
    
    if (progress) {
      progress.percentComplete = 100;
      console.log(
        `[Stream] Upload complete: ${progress.fileName}, ` +
        `Total: ${this.formatBytes(progress.totalBytes)}, ` +
        `Duration: ${((Date.now() - progress.startTime) / 1000).toFixed(1)}s, ` +
        `Avg throughput: ${this.formatBytes(progress.throughput)}/s`
      );
    }
    
    return { ...progress! };
  }

  /**
   * End the write stream safely
   */
  private endStream(stream: fs.WriteStream): Promise<void> {
    return new Promise((resolve, reject) => {
      stream.end(() => {
        resolve();
      });
      stream.once('error', reject);
    });
  }

  /**
   * Cancel an in-progress stream
   */
  async cancelStream(fileId: string): Promise<boolean> {
    const progress = this.activeStreams.get(fileId);
    const writeStream = this.writeStreams.get(fileId);
    
    if (!writeStream) {
      return false;
    }
    
    console.log(`[Stream] Cancelling upload for ${fileId}...`);
    
    // Destroy the write stream
    writeStream.destroy();
    
    // Clean up
    this.writeStreams.delete(fileId);
    this.activeStreams.delete(fileId);
    
    // Delete partial file
    const uploadDir = './uploads/streaming';
    const filePath = path.join(uploadDir, `${fileId}_${progress?.fileName || 'unknown'}`);
    
    try {
      await fs.promises.unlink(filePath);
      console.log(`[Stream] Deleted partial file: ${filePath}`);
    } catch (error: any) {
      console.warn(`[Stream] Failed to delete partial file:`, error.message);
    }
    
    return true;
  }

  /**
   * Get current progress for a stream
   */
  getProgress(fileId: string): StreamProgress | null {
    const progress = this.activeStreams.get(fileId);
    return progress ? { ...progress } : null;
  }

  /**
   * Get all active streams
   */
  getAllActiveStreams(): StreamProgress[] {
    return Array.from(this.activeStreams.values()).map(p => ({ ...p }));
  }

  /**
   * Resume a paused stream (if needed in future)
   */
  async resumeStream(fileId: string, startPosition: number): Promise<void> {
    const progress = this.activeStreams.get(fileId);
    if (!progress) {
      throw new Error(`Stream ${fileId} not found`);
    }
    
    console.log(`[Stream] Resuming upload from position ${startPosition}`);
    // Implementation would depend on client sending remaining chunks
  }

  /**
   * Format bytes to human-readable string
   */
  private formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  /**
   * Sleep helper
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Cleanup old streams (for maintenance)
   */
  cleanupOldStreams(maxAgeHours: number = 24): void {
    const now = Date.now();
    const maxAge = maxAgeHours * 60 * 60 * 1000;
    
    for (const [fileId, progress] of this.activeStreams.entries()) {
      const age = now - progress.startTime;
      if (age > maxAge) {
        console.log(`[Stream] Cleaning up old stream: ${fileId}`);
        this.cancelStream(fileId).catch(console.error);
      }
    }
  }
}

// Singleton instance
let streamingUploadInstance: StreamingUploadService | null = null;

export function getStreamingUpload(config?: Partial<StreamingConfig>): StreamingUploadService {
  if (!streamingUploadInstance) {
    streamingUploadInstance = new StreamingUploadService(config);
  }
  return streamingUploadInstance;
}

export default StreamingUploadService;
