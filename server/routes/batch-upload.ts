import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import { getBatchProcessor } from '../services/batch/batch-processor';
import { db } from '../services/db';

const router = Router();

// Configure multer for memory storage (we'll save to disk in the batch processor)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB per file
    files: 100, // Max 100 files per request
  },
});

/**
 * POST /api/batch/upload
 * Upload multiple files for batch processing
 */
router.post('/upload', upload.array('files', 100), async (req: Request, res: Response) => {
  const startTime = Date.now();
  
  try {
    const files = req.files as Express.Multer.File[];
    
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }
    
    console.log(`[Batch Upload] Received ${files.length} files`);
    
    // Prepare file metadata
    const caseId = req.body.caseId || 'default';
    const userId = req.body.userId || 'system';
    
    const fileMetadata = await Promise.all(
      files.map(async (file, index) => {
        const fileExt = path.extname(file.originalname);
        const fileName = `${Date.now()}_${index}${fileExt}`;
        const uploadDir = `./uploads/${caseId}`;
        
        // Ensure upload directory exists
        await fs.mkdir(uploadDir, { recursive: true });
        
        const filePath = path.join(uploadDir, fileName);
        
        // Write file to disk
        await fs.writeFile(filePath, file.buffer);
        
        return {
          filePath,
          metadata: {
            originalName: file.originalname,
            mimeType: file.mimetype,
            size: file.size,
            caseId,
            userId,
            uploadedAt: new Date().toISOString(),
          },
        };
      })
    );
    
    // Add to batch processor queue
    const batchProcessor = getBatchProcessor();
    const batchId = await batchProcessor.addToQueue(fileMetadata);
    
    const processingTime = Date.now() - startTime;
    
    res.json({
      success: true,
      batchId,
      filesUploaded: files.length,
      processingTime,
      message: `Files queued for batch processing`,
    });
  } catch (error: any) {
    console.error('[Batch Upload] Error:', error.message);
    res.status(500).json({
      error: 'Failed to process batch upload',
      details: error.message,
    });
  }
});

/**
 * GET /api/batch/status/:batchId
 * Get status of a specific batch
 */
router.get('/status/:batchId', async (req: Request, res: Response) => {
  try {
    const { batchId } = req.params;
    const batchProcessor = getBatchProcessor();
    
    const progress = await batchProcessor.getBatchProgress(batchId);
    
    if (!progress) {
      return res.status(404).json({ error: 'Batch not found' });
    }
    
    res.json({
      batchId,
      ...progress,
      elapsed: Date.now() - progress.startTime,
    });
  } catch (error: any) {
    console.error('[Batch Status] Error:', error.message);
    res.status(500).json({
      error: 'Failed to get batch status',
      details: error.message,
    });
  }
});

/**
 * GET /api/batch/stats
 * Get overall batch processing statistics
 */
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const batchProcessor = getBatchProcessor();
    const stats = batchProcessor.getStats();
    
    res.json({
      ...stats,
      activeBatches: batchProcessor.getAllBatchProgress(),
    });
  } catch (error: any) {
    console.error('[Batch Stats] Error:', error.message);
    res.status(500).json({
      error: 'Failed to get batch statistics',
      details: error.message,
    });
  }
});

/**
 * GET /api/batch/progress
 * Get progress for all active batches
 */
router.get('/progress', async (req: Request, res: Response) => {
  try {
    const batchProcessor = getBatchProcessor();
    const batches = batchProcessor.getAllBatchProgress();
    
    res.json({
      activeBatches: batches.length,
      batches,
    });
  } catch (error: any) {
    console.error('[Batch Progress] Error:', error.message);
    res.status(500).json({
      error: 'Failed to get batch progress',
      details: error.message,
    });
  }
});

/**
 * POST /api/batch/cancel/:batchId
 * Cancel a specific batch
 */
router.post('/cancel/:batchId', async (req: Request, res: Response) => {
  try {
    const { batchId } = req.params;
    const batchProcessor = getBatchProcessor();
    
    const cancelled = await batchProcessor.cancelBatch(batchId);
    
    if (!cancelled) {
      return res.status(404).json({ error: 'Batch not found' });
    }
    
    res.json({
      success: true,
      batchId,
      message: 'Batch cancelled successfully',
    });
  } catch (error: any) {
    console.error('[Batch Cancel] Error:', error.message);
    res.status(500).json({
      error: 'Failed to cancel batch',
      details: error.message,
    });
  }
});

/**
 * POST /api/batch/pause
 * Pause batch processing
 */
router.post('/pause', async (req: Request, res: Response) => {
  try {
    const batchProcessor = getBatchProcessor();
    batchProcessor.pause();
    
    res.json({
      success: true,
      message: 'Batch processing paused',
    });
  } catch (error: any) {
    console.error('[Batch Pause] Error:', error.message);
    res.status(500).json({
      error: 'Failed to pause batch processing',
      details: error.message,
    });
  }
});

/**
 * POST /api/batch/resume
 * Resume batch processing
 */
router.post('/resume', async (req: Request, res: Response) => {
  try {
    const batchProcessor = getBatchProcessor();
    batchProcessor.resume();
    
    res.json({
      success: true,
      message: 'Batch processing resumed',
    });
  } catch (error: any) {
    console.error('[Batch Resume] Error:', error.message);
    res.status(500).json({
      error: 'Failed to resume batch processing',
      details: error.message,
    });
  }
});

export default router;
