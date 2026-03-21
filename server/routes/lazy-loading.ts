import { Router, Request, Response } from 'express';
import { getLazyLoading, GraphQueryParams, TimelineQueryParams } from '../services/lazy-loading/lazy-loading';

const router = Router();

/**
 * GET /api/lazy/graph/entities
 * Load graph entities with pagination and lazy loading
 */
router.get('/graph/entities', async (req: Request, res: Response) => {
  try {
    const {
      caseId,
      page = '1',
      pageSize = '50',
      entityType,
      minConfidence,
      includeRelationships = 'false',
      relationshipDepth = '1',
      sortBy,
      sortOrder,
    } = req.query;
    
    if (!caseId) {
      return res.status(400).json({ error: 'caseId is required' });
    }
    
    const params: GraphQueryParams = {
      caseId: caseId as string,
      page: parseInt(page as string, 10),
      pageSize: parseInt(pageSize as string, 10),
      entityType: entityType as string | undefined,
      minConfidence: minConfidence ? parseFloat(minConfidence as string) : undefined,
      includeRelationships: includeRelationships === 'true',
      relationshipDepth: parseInt(relationshipDepth as string, 10),
      sortBy: sortBy as string | undefined,
      sortOrder: (sortOrder as 'asc' | 'desc') || 'desc',
    };
    
    const lazyLoading = getLazyLoading();
    const result = await lazyLoading.loadGraphEntities(params);
    
    res.json({
      success: true,
      ...result,
    });
  } catch (error: any) {
    console.error('[API] Lazy load graph entities error:', error.message);
    res.status(500).json({
      error: 'Failed to load graph entities',
      details: error.message,
    });
  }
});

/**
 * GET /api/lazy/timeline/events
 * Load timeline events with pagination and lazy loading
 */
router.get('/timeline/events', async (req: Request, res: Response) => {
  try {
    const {
      caseId,
      page = '1',
      pageSize = '50',
      startDate,
      endDate,
      eventType,
      includeSources = 'false',
      sortBy,
      sortOrder,
    } = req.query;
    
    if (!caseId) {
      return res.status(400).json({ error: 'caseId is required' });
    }
    
    const params: TimelineQueryParams = {
      caseId: caseId as string,
      page: parseInt(page as string, 10),
      pageSize: parseInt(pageSize as string, 10),
      startDate: startDate as string | undefined,
      endDate: endDate as string | undefined,
      eventType: eventType as string | undefined,
      includeSources: includeSources === 'false',
      sortBy: sortBy as string | undefined,
      sortOrder: (sortOrder as 'asc' | 'desc') || 'desc',
    };
    
    const lazyLoading = getLazyLoading();
    const result = await lazyLoading.loadTimelineEvents(params);
    
    res.json({
      success: true,
      ...result,
    });
  } catch (error: any) {
    console.error('[API] Lazy load timeline events error:', error.message);
    res.status(500).json({
      error: 'Failed to load timeline events',
      details: error.message,
    });
  }
});

/**
 * GET /api/lazy/entity/:entityId/relationships
 * Load relationships for a specific entity
 */
router.get('/entity/:entityId/relationships', async (req: Request, res: Response) => {
  try {
    const { entityId } = req.params;
    const { depth = '1' } = req.query;
    
    const lazyLoading = getLazyLoading();
    const relationships = await lazyLoading.loadEntityRelationships(entityId, parseInt(depth as string, 10));
    
    res.json({
      success: true,
      entityId,
      relationships,
    });
  } catch (error: any) {
    console.error('[API] Load entity relationships error:', error.message);
    res.status(500).json({
      error: 'Failed to load relationships',
      details: error.message,
    });
  }
});

/**
 * GET /api/lazy/event/:eventId/sources
 * Load source documents for an event
 */
router.get('/event/:eventId/sources', async (req: Request, res: Response) => {
  try {
    const { eventId } = req.params;
    
    const lazyLoading = getLazyLoading();
    const sources = await lazyLoading.loadEventSources(eventId);
    
    res.json({
      success: true,
      eventId,
      sources,
    });
  } catch (error: any) {
    console.error('[API] Load event sources error:', error.message);
    res.status(500).json({
      error: 'Failed to load event sources',
      details: error.message,
    });
  }
});

/**
 * GET /api/lazy/cursor
 * Load data with cursor-based pagination (more efficient for large datasets)
 */
router.get('/cursor', async (req: Request, res: Response) => {
  try {
    const {
      table,
      caseId,
      cursor,
      limit = '50',
      orderBy,
      filters,
    } = req.query;
    
    if (!table || !caseId) {
      return res.status(400).json({ error: 'table and caseId are required' });
    }
    
    const lazyLoading = getLazyLoading();
    const result = await lazyLoading.loadWithCursor(table as string, {
      caseId: caseId as string,
      cursor: cursor as string | undefined,
      limit: parseInt(limit as string, 10),
      orderBy: orderBy as string,
      filters: filters ? JSON.parse(filters as string) : undefined,
    });
    
    res.json({
      success: true,
      ...result,
    });
  } catch (error: any) {
    console.error('[API] Cursor pagination error:', error.message);
    res.status(500).json({
      error: 'Failed to load data with cursor',
      details: error.message,
    });
  }
});

/**
 * POST /api/lazy/preload
 * Preload related data for better UX
 */
router.post('/preload', async (req: Request, res: Response) => {
  try {
    const { entityId } = req.body;
    
    if (!entityId) {
      return res.status(400).json({ error: 'entityId is required' });
    }
    
    const lazyLoading = getLazyLoading();
    await lazyLoading.preloadRelatedData(entityId);
    
    res.json({
      success: true,
      message: `Preloading initiated for ${entityId}`,
    });
  } catch (error: any) {
    console.error('[API] Preload error:', error.message);
    res.status(500).json({
      error: 'Failed to preload data',
      details: error.message,
    });
  }
});

/**
 * GET /api/lazy/cache/stats
 * Get cache statistics
 */
router.get('/cache/stats', async (req: Request, res: Response) => {
  try {
    const lazyLoading = getLazyLoading();
    const stats = lazyLoading.getCacheStats();
    
    res.json({
      success: true,
      stats,
    });
  } catch (error: any) {
    console.error('[API] Cache stats error:', error.message);
    res.status(500).json({
      error: 'Failed to get cache stats',
      details: error.message,
    });
  }
});

export default router;
