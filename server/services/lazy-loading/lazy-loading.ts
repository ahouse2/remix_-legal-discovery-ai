import { db } from '../db';
import { getRedisCache } from '../cache/redis-cache';

export interface PaginationParams {
  page: number;
  pageSize: number;
  cursor?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResult<T> {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    hasMore: boolean;
    nextCursor?: string;
    prevCursor?: string;
  };
}

export interface GraphQueryParams extends PaginationParams {
  caseId: string;
  entityType?: string;
  minConfidence?: number;
  includeRelationships?: boolean;
  relationshipDepth?: number;
}

export interface TimelineQueryParams extends PaginationParams {
  caseId: string;
  startDate?: string;
  endDate?: string;
  eventType?: string;
  includeSources?: boolean;
}

export interface LazyLoadConfig {
  defaultPageSize: number;
  maxPageSize: number;
  cacheTTL: number;
  preloadEnabled: boolean;
}

class LazyLoadingService {
  private config: LazyLoadConfig;
  private cache = getRedisCache();

  constructor(config?: Partial<LazyLoadConfig>) {
    this.config = {
      defaultPageSize: parseInt(process.env.LAZY_DEFAULT_PAGE_SIZE || '50', 10),
      maxPageSize: parseInt(process.env.LAZY_MAX_PAGE_SIZE || '200', 10),
      cacheTTL: parseInt(process.env.LAZY_CACHE_TTL || '300', 10), // 5 minutes
      preloadEnabled: process.env.LAZY_PRELOAD_ENABLED !== 'false',
      ...config,
    };
  }

  /**
   * Load graph entities with pagination and lazy loading
   */
  async loadGraphEntities(params: GraphQueryParams): Promise<PaginatedResult<any>> {
    const cacheKey = `graph:${params.caseId}:entities:${JSON.stringify(params)}`;
    
    // Try cache first
    const cached = await this.cache.get<PaginatedResult<any>>(cacheKey);
    if (cached) {
      console.log(`[LazyLoad] Cache HIT: ${cacheKey}`);
      return cached;
    }
    
    console.log(`[LazyLoad] Loading graph entities for case ${params.caseId}...`);
    
    // Validate pagination
    const pageSize = Math.min(
      params.pageSize || this.config.defaultPageSize,
      this.config.maxPageSize
    );
    const offset = (params.page - 1) * pageSize;
    
    // Build query with filters
    let whereClause = 'WHERE e.caseId = ?';
    const queryParams: any[] = [params.caseId];
    
    if (params.entityType) {
      whereClause += ' AND e.type = ?';
      queryParams.push(params.entityType);
    }
    
    if (params.minConfidence !== undefined) {
      whereClause += ' AND e.confidence >= ?';
      queryParams.push(params.minConfidence);
    }
    
    // Get total count
    const countQuery = `SELECT COUNT(*) as count FROM entities e ${whereClause}`;
    const countResult = db.prepare(countQuery).get(...queryParams) as { count: number };
    const totalItems = countResult.count;
    
    // Get paginated data
    const sortBy = params.sortBy || 'createdAt';
    const sortOrder = params.sortOrder || 'desc';
    
    const dataQuery = `
      SELECT 
        e.id,
        e.name,
        e.type,
        e.properties,
        e.confidence,
        e.createdAt,
        e.updatedAt
      FROM entities e
      ${whereClause}
      ORDER BY ${sortBy} ${sortOrder}
      LIMIT ? OFFSET ?
    `;
    
    const entities = db.prepare(dataQuery).all(...queryParams, pageSize, offset);
    
    // Load relationships if requested
    if (params.includeRelationships) {
      for (const entity of entities) {
        entity.relationships = await this.loadEntityRelationships(entity.id, params.relationshipDepth || 1);
      }
    }
    
    // Calculate pagination
    const totalPages = Math.ceil(totalItems / pageSize);
    const hasMore = params.page < totalPages;
    
    const result: PaginatedResult<any> = {
      data: entities,
      pagination: {
        page: params.page,
        pageSize,
        totalItems,
        totalPages,
        hasMore,
        nextCursor: hasMore ? String(params.page + 1) : undefined,
        prevCursor: params.page > 1 ? String(params.page - 1) : undefined,
      },
    };
    
    // Cache the result
    await this.cache.set(cacheKey, result, this.config.cacheTTL);
    
    console.log(`[LazyLoad] Loaded ${entities.length} entities (page ${params.page}/${totalPages})`);
    
    return result;
  }

  /**
   * Load timeline events with pagination and lazy loading
   */
  async loadTimelineEvents(params: TimelineQueryParams): Promise<PaginatedResult<any>> {
    const cacheKey = `timeline:${params.caseId}:events:${JSON.stringify(params)}`;
    
    // Try cache first
    const cached = await this.cache.get<PaginatedResult<any>>(cacheKey);
    if (cached) {
      console.log(`[LazyLoad] Cache HIT: ${cacheKey}`);
      return cached;
    }
    
    console.log(`[LazyLoad] Loading timeline events for case ${params.caseId}...`);
    
    // Validate pagination
    const pageSize = Math.min(
      params.pageSize || this.config.defaultPageSize,
      this.config.maxPageSize
    );
    const offset = (params.page - 1) * pageSize;
    
    // Build query with filters
    let whereClause = 'WHERE e.caseId = ?';
    const queryParams: any[] = [params.caseId];
    
    if (params.startDate) {
      whereClause += ' AND e.eventDate >= ?';
      queryParams.push(params.startDate);
    }
    
    if (params.endDate) {
      whereClause += ' AND e.eventDate <= ?';
      queryParams.push(params.endDate);
    }
    
    if (params.eventType) {
      whereClause += ' AND e.eventType = ?';
      queryParams.push(params.eventType);
    }
    
    // Get total count
    const countQuery = `SELECT COUNT(*) as count FROM events e ${whereClause}`;
    const countResult = db.prepare(countQuery).get(...queryParams) as { count: number };
    const totalItems = countResult.count;
    
    // Get paginated data
    const sortBy = params.sortBy || 'eventDate';
    const sortOrder = params.sortOrder || 'desc';
    
    const dataQuery = `
      SELECT 
        e.id,
        e.eventDate,
        e.eventType,
        e.description,
        e.participants,
        e.location,
        e.confidence,
        e.createdAt
      FROM events e
      ${whereClause}
      ORDER BY ${sortBy} ${sortOrder}
      LIMIT ? OFFSET ?
    `;
    
    const events = db.prepare(dataQuery).all(...queryParams, pageSize, offset);
    
    // Load source documents if requested
    if (params.includeSources) {
      for (const event of events) {
        event.sources = await this.loadEventSources(event.id);
      }
    }
    
    // Calculate pagination
    const totalPages = Math.ceil(totalItems / pageSize);
    const hasMore = params.page < totalPages;
    
    const result: PaginatedResult<any> = {
      data: events,
      pagination: {
        page: params.page,
        pageSize,
        totalItems,
        totalPages,
        hasMore,
        nextCursor: hasMore ? String(params.page + 1) : undefined,
        prevCursor: params.page > 1 ? String(params.page - 1) : undefined,
      },
    };
    
    // Cache the result
    await this.cache.set(cacheKey, result, this.config.cacheTTL);
    
    console.log(`[LazyLoad] Loaded ${events.length} events (page ${params.page}/${totalPages})`);
    
    return result;
  }

  /**
   * Load relationships for a specific entity
   */
  async loadEntityRelationships(entityId: string, depth: number = 1): Promise<any[]> {
    const cacheKey = `entity:${entityId}:relationships:${depth}`;
    
    // Try cache first
    const cached = await this.cache.get<any[]>(cacheKey);
    if (cached) {
      return cached;
    }
    
    const query = `
      SELECT 
        r.id,
        r.sourceId,
        r.targetId,
        r.type,
        r.properties,
        r.confidence,
        e1.name as sourceName,
        e2.name as targetName
      FROM relationships r
      JOIN entities e1 ON r.sourceId = e1.id
      JOIN entities e2 ON r.targetId = e2.id
      WHERE r.sourceId = ? OR r.targetId = ?
      LIMIT ?
    `;
    
    const relationships = db.prepare(query).all(entityId, entityId, 100);
    
    // Cache the result
    await this.cache.set(cacheKey, relationships, this.config.cacheTTL);
    
    return relationships;
  }

  /**
   * Load source documents for an event
   */
  async loadEventSources(eventId: string): Promise<any[]> {
    const cacheKey = `event:${eventId}:sources`;
    
    // Try cache first
    const cached = await this.cache.get<any[]>(cacheKey);
    if (cached) {
      return cached;
    }
    
    const query = `
      SELECT 
        ec.fileId,
        f.fileName,
        f.mimeType,
        ec.chunkId,
        ec.relevanceScore
      FROM event_citations ec
      JOIN files f ON ec.fileId = f.id
      WHERE ec.eventId = ?
      ORDER BY ec.relevanceScore DESC
      LIMIT 10
    `;
    
    const sources = db.prepare(query).all(eventId);
    
    // Cache the result
    await this.cache.set(cacheKey, sources, this.config.cacheTTL);
    
    return sources;
  }

  /**
   * Cursor-based pagination for large datasets (more efficient than offset)
   */
  async loadWithCursor<T>(
    tableName: string,
    params: {
      caseId: string;
      cursor?: string;
      limit?: number;
      orderBy?: string;
      filters?: Record<string, any>;
    }
  ): Promise<{ data: T[]; nextCursor?: string; hasMore: boolean }> {
    const limit = Math.min(params.limit || this.config.defaultPageSize, this.config.maxPageSize);
    const orderBy = params.orderBy || 'id';
    
    let whereClause = 'WHERE caseId = ?';
    const queryParams: any[] = [params.caseId];
    
    // Add cursor-based filtering
    if (params.cursor) {
      whereClause += ` AND ${orderBy} > ?`;
      queryParams.push(params.cursor);
    }
    
    // Add custom filters
    if (params.filters) {
      for (const [key, value] of Object.entries(params.filters)) {
        whereClause += ` AND ${key} = ?`;
        queryParams.push(value);
      }
    }
    
    const query = `
      SELECT *
      FROM ${tableName}
      ${whereClause}
      ORDER BY ${orderBy}
      LIMIT ?
    `;
    
    const data = db.prepare(query).all(...queryParams, limit + 1); // Fetch one extra to check hasMore
    
    const hasMore = data.length > limit;
    const resultData = hasMore ? data.slice(0, limit) : data;
    
    const nextCursor = hasMore && resultData.length > 0 
      ? String((resultData[resultData.length - 1] as any)[orderBy])
      : undefined;
    
    return {
      data: resultData as T[],
      nextCursor,
      hasMore,
    };
  }

  /**
   * Preload related data for better UX
   */
  async preloadRelatedData(entityId: string): Promise<void> {
    if (!this.config.preloadEnabled) {
      return;
    }
    
    console.log(`[LazyLoad] Preloading related data for ${entityId}`);
    
    // Preload relationships
    this.loadEntityRelationships(entityId, 1).catch(console.error);
    
    // Preload sources if it's an event
    const isEvent = true; // Check entity type in real implementation
    if (isEvent) {
      this.loadEventSources(entityId).catch(console.error);
    }
  }

  /**
   * Invalidate cache for specific data
   */
  async invalidateCache(pattern: string): Promise<void> {
    console.log(`[LazyLoad] Invalidating cache pattern: ${pattern}`);
    // This would use Redis SCAN to find and delete matching keys
    // For now, just log it
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): any {
    return this.cache.getStats();
  }
}

// Singleton instance
let lazyLoadingInstance: LazyLoadingService | null = null;

export function getLazyLoading(config?: Partial<LazyLoadConfig>): LazyLoadingService {
  if (!lazyLoadingInstance) {
    lazyLoadingInstance = new LazyLoadingService(config);
  }
  return lazyLoadingInstance;
}

export default LazyLoadingService;
