import { Router, Request, Response } from 'express';
import { getStreamingUpload, StreamMetadata } from '../services/streaming/streaming-upload';

const router = Router();

/**
 * POST /api/stream/initiate
 * Initiate a new streaming upload
 */
router.post('/initiate', async (req: Request, res: Response) => {
  try {
    const { fileName, fileSize, mimeType, caseId, userId } = req.body;
    
    if (!fileName || !fileSize) {
      return res.status(400).json({ error: 'fileName and fileSize are required' });
    }
    
    const streamingUpload = getStreamingUpload();
    
    const metadata: StreamMetadata = {
      fileId: '', // Will be generated
      fileName,
      mimeType: mimeType || 'application/octet-stream',
      totalSize: fileSize,
      caseId: caseId || 'default',
      userId: userId || 'system',
    };
    
    const result = await streamingUpload.initiateStream(metadata);
    
    console.log(`[API] Stream initiated: ${result.fileId}`);
    
    res.json({
      success: true,
      fileId: result.fileId,
      uploadUrl: result.uploadUrl,
      chunkSize: 65536, // 64KB chunks
      message: 'Stream initialized. Start uploading chunks.',
    });
  } catch (error: any) {
    console.error('[API] Stream initiation error:', error.message);
    res.status(500).json({
      error: 'Failed to initiate stream',
      details: error.message,
    });
  }
});

/**
 * POST /api/stream/upload/:fileId
 * Upload a chunk of data
 */
router.post('/upload/:fileId', async (req: Request, res: Response) => {
  try {
    const { fileId } = req.params;
    const { chunkIndex, isLastChunk } = req.body;
    
    if (chunkIndex === undefined) {
      return res.status(400).json({ error: 'chunkIndex is required' });
    }
    
    // Get chunk data from request body (for base64) or as raw buffer
    const chunk = Buffer.isBuffer(req.body.chunk) 
      ? req.body.chunk 
      : Buffer.from(req.body.chunk, 'base64');
    
    if (!chunk || chunk.length === 0) {
      return res.status(400).json({ error: 'Chunk data is required' });
    }
    
    const streamingUpload = getStreamingUpload();
    
    const progress = await streamingUpload.processChunk(
      fileId,
      chunk,
      chunkIndex,
      isLastChunk === true
    );
    
    res.json({
      success: true,
      fileId,
      chunkIndex,
      progress: {
        uploadedBytes: progress.uploadedBytes,
        percentComplete: progress.percentComplete,
        throughput: progress.throughput,
      },
      isComplete: isLastChunk === true,
    });
  } catch (error: any) {
    console.error('[API] Chunk upload error:', error.message);
    res.status(500).json({
      error: 'Failed to upload chunk',
      details: error.message,
    });
  }
});

/**
 * GET /api/stream/progress/:fileId
 * Get upload progress for a specific file
 */
router.get('/progress/:fileId', async (req: Request, res: Response) => {
  try {
    const { fileId } = req.params;
    const streamingUpload = getStreamingUpload();
    
    const progress = streamingUpload.getProgress(fileId);
    
    if (!progress) {
      return res.status(404).json({ error: 'Stream not found' });
    }
    
    res.json({
      success: true,
      progress,
    });
  } catch (error: any) {
    console.error('[API] Progress check error:', error.message);
    res.status(500).json({
      error: 'Failed to get progress',
      details: error.message,
    });
  }
});

/**
 * GET /api/stream/active
 * Get all active streaming uploads
 */
router.get('/active', async (req: Request, res: Response) => {
  try {
    const streamingUpload = getStreamingUpload();
    const streams = streamingUpload.getAllActiveStreams();
    
    res.json({
      success: true,
      count: streams.length,
      streams,
    });
  } catch (error: any) {
    console.error('[API] Active streams error:', error.message);
    res.status(500).json({
      error: 'Failed to get active streams',
      details: error.message,
    });
  }
});

/**
 * POST /api/stream/cancel/:fileId
 * Cancel an in-progress stream
 */
router.post('/cancel/:fileId', async (req: Request, res: Response) => {
  try {
    const { fileId } = req.params;
    const streamingUpload = getStreamingUpload();
    
    const cancelled = await streamingUpload.cancelStream(fileId);
    
    if (!cancelled) {
      return res.status(404).json({ error: 'Stream not found' });
    }
    
    res.json({
      success: true,
      fileId,
      message: 'Stream cancelled successfully',
    });
  } catch (error: any) {
    console.error('[API] Stream cancellation error:', error.message);
    res.status(500).json({
      error: 'Failed to cancel stream',
      details: error.message,
    });
  }
});

/**
 * GET /api/stream/stats
 * Get streaming statistics
 */
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const streamingUpload = getStreamingUpload();
    const activeStreams = streamingUpload.getAllActiveStreams();
    
    const stats = {
      activeStreams: activeStreams.length,
      totalUploading: activeStreams.reduce((sum, s) => sum + s.uploadedBytes, 0),
      totalSize: activeStreams.reduce((sum, s) => sum + s.totalBytes, 0),
      averageThroughput: activeStreams.length > 0
        ? activeStreams.reduce((sum, s) => sum + s.throughput, 0) / activeStreams.length
        : 0,
    };
    
    res.json({
      success: true,
      stats,
    });
  } catch (error: any) {
    console.error('[API] Stats error:', error.message);
    res.status(500).json({
      error: 'Failed to get stats',
      details: error.message,
    });
  }
});

export default router;
