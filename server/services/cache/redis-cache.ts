import Redis from 'ioredis';
import { createClient } from 'redis';

export interface CacheConfig {
  host: string;
  port: number;
  password?: string;
  db?: number;
  keyPrefix?: string;
  defaultTTL?: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
  sets: number;
  deletes: number;
  hitRate: number;
}

/**
 * Redis Cache Service for Legal Discovery AI
 * Provides caching for frequently accessed data:
 * - Graph queries (entity neighborhoods, relationship traversals)
 * - Settings and configuration
 * - File metadata and processing status
 * - Timeline events
 * - User session data
 */
class RedisCacheService {
  private client: ReturnType<typeof createClient> | null = null;
  private legacyClient: Redis | null = null;
  private config: CacheConfig;
  private stats: CacheStats = {
    hits: 0,
    misses: 0,
    sets: 0,
    deletes: 0,
    hitRate: 0,
  };
  private connected = false;
  private useLegacyClient = false;

  constructor(config?: Partial<CacheConfig>) {
    this.config = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379', 10),
      password: process.env.REDIS_PASSWORD,
      db: parseInt(process.env.REDIS_DB || '0', 10),
      keyPrefix: process.env.REDIS_KEY_PREFIX || 'ldai:',
      defaultTTL: parseInt(process.env.REDIS_DEFAULT_TTL || '300', 10),
      ...config,
    };
  }

  /**
   * Initialize Redis connection
   * Tries modern redis v4 client first, falls back to ioredis
   */
  async connect(): Promise<boolean> {
    try {
      // Try modern redis v4 client first
      const url = this.config.password
        ? `redis://default:${this.config.password}@${this.config.host}:${this.config.port}/${this.config.db}`
        : `redis://${this.config.host}:${this.config.port}/${this.config.db}`;

      this.client = createClient({ url });

      this.client.on('error', (err) => {
        console.error('[Redis] Client error:', err.message);
        this.connected = false;
      });

      this.client.on('connect', () => {
        console.log('[Redis] Connected successfully');
        this.connected = true;
      });

      await this.client.connect();
      this.useLegacyClient = false;
      return true;
    } catch (error: any) {
      console.warn('[Redis] Modern client failed, trying legacy ioredis...');
      
      try {
        // Fallback to ioredis
        this.legacyClient = new Redis({
          host: this.config.host,
          port: this.config.port,
          password: this.config.password,
          db: this.config.db,
          keyPrefix: this.config.keyPrefix,
          retryStrategy: (times) => Math.min(times * 50, 2000),
        });

        this.legacyClient.on('error', (err) => {
          console.error('[Redis] Legacy client error:', err.message);
          this.connected = false;
        });

        this.legacyClient.on('connect', () => {
          console.log('[Redis] Legacy client connected successfully');
          this.connected = true;
        });

        await this.legacyClient.ping();
        this.useLegacyClient = true;
        return true;
      } catch (legacyError: any) {
        console.error('[Redis] All connection attempts failed:', legacyError.message);
        this.connected = false;
        return false;
      }
    }
  }

  /**
   * Disconnect from Redis
   */
  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.quit();
      this.client = null;
    }
    if (this.legacyClient) {
      this.legacyClient.quit();
      this.legacyClient = null;
    }
    this.connected = false;
    console.log('[Redis] Disconnected');
  }

  /**
   * Get value from cache
   */
  async get<T>(key: string): Promise<T | null> {
    const fullKey = `${this.config.keyPrefix}${key}`;
    
    try {
      let value: string | null;
      
      if (this.useLegacyClient) {
        value = await this.legacyClient!.get(fullKey);
      } else if (this.client) {
        value = await this.client.get(fullKey);
      } else {
        throw new Error('Redis not connected');
      }

      if (value === null) {
        this.stats.misses++;
        this.updateHitRate();
        return null;
      }

      this.stats.hits++;
      this.updateHitRate();
      return JSON.parse(value) as T;
    } catch (error: any) {
      console.error(`[Redis] GET error for key ${key}:`, error.message);
      this.stats.misses++;
      this.updateHitRate();
      return null;
    }
  }

  /**
   * Set value in cache with optional TTL
   */
  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<boolean> {
    const fullKey = `${this.config.keyPrefix}${key}`;
    const ttl = ttlSeconds ?? this.config.defaultTTL;
    
    try {
      const serialized = JSON.stringify(value);
      
      if (this.useLegacyClient) {
        if (ttl > 0) {
          await this.legacyClient!.setex(fullKey, ttl, serialized);
        } else {
          await this.legacyClient!.set(fullKey, serialized);
        }
      } else if (this.client) {
        if (ttl > 0) {
          await this.client.setEx(fullKey, ttl, serialized);
        } else {
          await this.client.set(fullKey, serialized);
        }
      } else {
        throw new Error('Redis not connected');
      }

      this.stats.sets++;
      return true;
    } catch (error: any) {
      console.error(`[Redis] SET error for key ${key}:`, error.message);
      return false;
    }
  }

  /**
   * Delete value from cache
   */
  async delete(key: string): Promise<boolean> {
    const fullKey = `${this.config.keyPrefix}${key}`;
    
    try {
      if (this.useLegacyClient) {
        await this.legacyClient!.del(fullKey);
      } else if (this.client) {
        await this.client.del(fullKey);
      } else {
        throw new Error('Redis not connected');
      }

      this.stats.deletes++;
      return true;
    } catch (error: any) {
      console.error(`[Redis] DELETE error for key ${key}:`, error.message);
      return false;
    }
  }

  /**
   * Delete multiple keys by pattern
   */
  async deleteByPattern(pattern: string): Promise<number> {
    const fullPattern = `${this.config.keyPrefix}${pattern}`;
    let deletedCount = 0;
    
    try {
      if (this.useLegacyClient) {
        const keys = await this.legacyClient!.keys(fullPattern);
        if (keys.length > 0) {
          deletedCount = await this.legacyClient!.del(...keys);
        }
      } else if (this.client) {
        // Note: SCAN is preferred over KEYS in production
        const keys = await this.client.keys(fullPattern);
        if (keys.length > 0) {
          deletedCount = await this.client.del(keys);
        }
      } else {
        throw new Error('Redis not connected');
      }

      this.stats.deletes += deletedCount;
      return deletedCount;
    } catch (error: any) {
      console.error(`[Redis] DELETE BY PATTERN error for ${pattern}:`, error.message);
      return 0;
    }
  }

  /**
   * Check if key exists in cache
   */
  async exists(key: string): Promise<boolean> {
    const fullKey = `${this.config.keyPrefix}${key}`;
    
    try {
      if (this.useLegacyClient) {
        const result = await this.legacyClient!.exists(fullKey);
        return result > 0;
      } else if (this.client) {
        const result = await this.client.exists(fullKey);
        return result > 0;
      } else {
        throw new Error('Redis not connected');
      }
    } catch (error: any) {
      console.error(`[Redis] EXISTS error for key ${key}:`, error.message);
      return false;
    }
  }

  /**
   * Get remaining TTL for a key
   */
  async getTTL(key: string): Promise<number> {
    const fullKey = `${this.config.keyPrefix}${key}`;
    
    try {
      if (this.useLegacyClient) {
        return await this.legacyClient!.ttl(fullKey);
      } else if (this.client) {
        return await this.client.tTL(fullKey);
      } else {
        throw new Error('Redis not connected');
      }
    } catch (error: any) {
      console.error(`[Redis] TTL error for key ${key}:`, error.message);
      return -2; // Key doesn't exist
    }
  }

  /**
   * Increment a counter atomically
   */
  async increment(key: string, by?: number): Promise<number> {
    const fullKey = `${this.config.keyPrefix}${key}`;
    const increment = by ?? 1;
    
    try {
      if (this.useLegacyClient) {
        return await this.legacyClient!.incrby(fullKey, increment);
      } else if (this.client) {
        return await this.client.incrBy(fullKey, increment);
      } else {
        throw new Error('Redis not connected');
      }
    } catch (error: any) {
      console.error(`[Redis] INCREMENT error for key ${key}:`, error.message);
      return 0;
    }
  }

  /**
   * Cache wrapper for async functions with automatic memoization
   */
  async wrap<T>(
    key: string,
    fn: () => Promise<T>,
    ttlSeconds?: number
  ): Promise<T> {
    // Try cache first
    const cached = await this.get<T>(key);
    if (cached !== null) {
      console.log(`[Redis] CACHE HIT: ${key}`);
      return cached;
    }

    console.log(`[Redis] CACHE MISS: ${key}, executing function...`);
    
    // Execute function and cache result
    const result = await fn();
    await this.set(key, result, ttlSeconds);
    
    return result;
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    this.updateHitRate();
    return { ...this.stats };
  }

  /**
   * Reset cache statistics
   */
  resetStats(): void {
    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0,
      hitRate: 0,
    };
  }

  /**
   * Check if Redis is connected
   */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Ping Redis server
   */
  async ping(): Promise<string> {
    try {
      if (this.useLegacyClient) {
        return await this.legacyClient!.ping();
      } else if (this.client) {
        return await this.client.ping();
      } else {
        throw new Error('Redis not connected');
      }
    } catch (error: any) {
      return `Error: ${error.message}`;
    }
  }

  /**
   * Flush all keys in current database (DANGEROUS - use with caution)
   */
  async flushDB(): Promise<void> {
    console.warn('[Redis] FLUSHDB called - deleting all keys in current database!');
    
    try {
      if (this.useLegacyClient) {
        await this.legacyClient!.flushdb();
      } else if (this.client) {
        await this.client.flushDb();
      }
    } catch (error: any) {
      console.error('[Redis] FLUSHDB error:', error.message);
    }
  }

  private updateHitRate(): void {
    const total = this.stats.hits + this.stats.misses;
    this.stats.hitRate = total > 0 ? (this.stats.hits / total) * 100 : 0;
  }
}

// Singleton instance
let redisCacheInstance: RedisCacheService | null = null;

/**
 * Get or create Redis cache singleton
 */
export function getRedisCache(config?: Partial<CacheConfig>): RedisCacheService {
  if (!redisCacheInstance) {
    redisCacheInstance = new RedisCacheService(config);
  }
  return redisCacheInstance;
}

// Export the class for testing
export { RedisCacheService };
