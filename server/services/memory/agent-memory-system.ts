import { Database } from 'better-sqlite3';
import { VectorStore } from './vector-store.js';
import { embedText } from '../llm.js';

export interface Memory {
  id: string;
  type: 'episodic' | 'semantic' | 'procedural';
  content: string;
  metadata: {
    caseId?: string;
    fileId?: string;
    source?: string;
    timestamp: string;
    importance?: number;
    tags?: string[];
  };
  embedding?: number[];
  createdAt: string;
  lastAccessedAt?: string;
  accessCount: number;
}

export interface MemoryQuery {
  text?: string;
  type?: 'episodic' | 'semantic' | 'procedural';
  caseId?: string;
  tags?: string[];
  limit?: number;
  minImportance?: number;
}

/**
 * Agent Memory System - Inspired by cognitive architecture
 * 
 * Three types of memory:
 * 1. Episodic: Specific events and experiences (e.g., "File X was processed on date Y")
 * 2. Semantic: General knowledge and facts (e.g., "California Family Code § 3020 defines best interest of child")
 * 3. Procedural: How-to knowledge and skills (e.g., "How to extract entities from legal documents")
 */
export class AgentMemorySystem {
  private db: Database;
  private vectorStore: VectorStore;
  private decayInterval: NodeJS.Timeout | null = null;

  constructor(db: Database, vectorStore: VectorStore) {
    this.db = db;
    this.vectorStore = vectorStore;
    this.initializeTables();
  }

  /**
   * Initialize memory tables with proper schema
   */
  private initializeTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS agent_memories (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK(type IN ('episodic', 'semantic', 'procedural')),
        content TEXT NOT NULL,
        metadata JSON NOT NULL,
        embedding JSON,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
        lastAccessedAt TEXT,
        accessCount INTEGER DEFAULT 0,
        importance REAL DEFAULT 0.5
      );

      CREATE INDEX IF NOT EXISTS idx_memory_type ON agent_memories(type);
      CREATE INDEX IF NOT EXISTS idx_memory_case ON agent_memories(metadata->>'$.caseId');
      CREATE INDEX IF NOT EXISTS idx_memory_created ON agent_memories(createdAt);
      CREATE INDEX IF NOT EXISTS idx_memory_importance ON agent_memories(importance DESC);
      
      CREATE VIRTUAL TABLE IF NOT EXISTS memory_vectors USING vec0(
        embedding float[768],
        memory_id TEXT,
        distance_metric='cosine'
      );
    `);
  }

  /**
   * Form a new memory - handles encoding and storage
   */
  async formMemory(memory: Omit<Memory, 'id' | 'createdAt' | 'accessCount'>): Promise<string> {
    const id = `mem-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    // Generate embedding for semantic search
    let embedding: number[] | undefined;
    if (memory.type === 'semantic' || memory.type === 'episodic') {
      embedding = await embedText(memory.content);
    }

    const stmt = this.db.prepare(`
      INSERT INTO agent_memories (id, type, content, metadata, embedding, importance)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      memory.type,
      memory.content,
      JSON.stringify(memory.metadata),
      embedding ? JSON.stringify(embedding) : null,
      memory.metadata.importance || 0.5
    );

    // Store in vector index if we have embedding
    if (embedding) {
      this.vectorStore.insert('memory_vectors', id, embedding);
    }

    console.log(`[Memory] Formed ${memory.type} memory: ${id.substring(0, 12)}...`);
    return id;
  }

  /**
   * Retrieve memories based on query - combines vector + metadata filtering
   */
  async retrieveMemories(query: MemoryQuery): Promise<Memory[]> {
    const memories: Memory[] = [];

    // Step 1: Filter by metadata first (fast)
    let whereClauses: string[] = ['1=1'];
    const params: any[] = [];

    if (query.type) {
      whereClauses.push('type = ?');
      params.push(query.type);
    }

    if (query.caseId) {
      whereClauses.push("metadata->>'$.caseId' = ?");
      params.push(query.caseId);
    }

    if (query.minImportance !== undefined) {
      whereClauses.push('importance >= ?');
      params.push(query.minImportance);
    }

    const baseQuery = `SELECT * FROM agent_memories WHERE ${whereClauses.join(' AND ')}`;

    // Step 2: If text query, use vector similarity
    if (query.text) {
      const queryEmbedding = await embedText(query.text);
      
      // Use vector similarity with metadata filtering
      const vectorResults = this.vectorStore.search('memory_vectors', queryEmbedding, query.limit || 10);
      
      if (vectorResults.length > 0) {
        const memoryIds = vectorResults.map(r => r.memory_id);
        const detailedStmt = this.db.prepare(
          `${baseQuery} AND id IN (${memoryIds.map(() => '?').join(',')}) ORDER BY importance DESC`
        );
        
        const rows = detailedStmt.all(...params, ...memoryIds) as any[];
        memories.push(...rows.map(row => this.parseMemoryRow(row)));
      }
    } else {
      // No text query, just metadata filter
      const stmt = this.db.prepare(`${baseQuery} ORDER BY importance DESC, createdAt DESC LIMIT ?`);
      const rows = stmt.all(...params, query.limit || 10) as any[];
      memories.push(...rows.map(row => this.parseMemoryRow(row)));
    }

    // Update access timestamps
    memories.forEach(memory => {
      this.db.prepare(`
        UPDATE agent_memories 
        SET lastAccessedAt = CURRENT_TIMESTAMP, accessCount = accessCount + 1 
        WHERE id = ?
      `).run(memory.id);
    });

    return memories;
  }

  /**
   * Get working memory - most recently accessed + important memories for current context
   */
  async getWorkingMemory(caseId: string, limit: number = 20): Promise<Memory[]> {
    const recentMemories = await this.retrieveMemories({
      caseId,
      limit: limit / 2,
      minImportance: 0.3
    });

    const importantMemories = await this.retrieveMemories({
      caseId,
      limit: limit / 2,
      minImportance: 0.7
    });

    // Deduplicate and combine
    const uniqueMemories = new Map<string, Memory>();
    [...recentMemories, ...importantMemories].forEach(m => uniqueMemories.set(m.id, m));
    
    return Array.from(uniqueMemories.values())
      .sort((a, b) => (b.importance || 0) - (a.importance || 0))
      .slice(0, limit);
  }

  /**
   * Consolidate memories - merge similar memories to prevent duplication
   * Run periodically to maintain memory efficiency
   */
  async consolidateMemories(caseId?: string): Promise<void> {
    console.log('[Memory] Running consolidation...');
    
    const whereClause = caseId ? "metadata->>'$.caseId' = ?" : '1=1';
    const params = caseId ? [caseId] : [];

    // Find clusters of similar memories
    const memories = this.db.prepare(`
      SELECT * FROM agent_memories 
      WHERE ${whereClause} AND type = 'semantic'
      ORDER BY createdAt DESC
    `).all(...params) as any[];

    const clusters: Map<string, Memory[]> = new Map();
    
    for (const memory of memories) {
      const parsed = this.parseMemoryRow(memory);
      if (!parsed.embedding) continue;

      // Find existing cluster with high similarity
      let foundCluster = false;
      for (const [clusterId, clusterMemories] of clusters.entries()) {
        const similarity = this.cosineSimilarity(parsed.embedding!, clusterMemories[0].embedding!);
        if (similarity > 0.85) {
          clusters.get(clusterId)!.push(parsed);
          foundCluster = true;
          break;
        }
      }

      if (!foundCluster) {
        clusters.set(memory.id, [parsed]);
      }
    }

    // Merge large clusters
    for (const [clusterId, clusterMemories] of clusters.entries()) {
      if (clusterMemories.length >= 3) {
        await this.mergeMemories(clusterMemories);
      }
    }
  }

  /**
   * Merge multiple similar memories into one consolidated memory
   */
  private async mergeMemories(memories: Memory[]): Promise<string> {
    const mergedContent = memories.map(m => m.content).join('\n\n');
    const avgImportance = memories.reduce((sum, m) => sum + (m.importance || 0), 0) / memories.length;
    
    const mergedMemory: Omit<Memory, 'id' | 'createdAt' | 'accessCount'> = {
      type: memories[0].type,
      content: `[CONSOLIDATED] ${mergedContent}`,
      metadata: {
        ...memories[0].metadata,
        mergedFrom: memories.map(m => m.id),
        mergeDate: new Date().toISOString()
      },
      embedding: memories[0].embedding,
      createdAt: new Date().toISOString(),
      importance: Math.min(avgImportance * 1.1, 1.0) // Slight boost for consolidated memory
    };

    const newId = await this.formMemory(mergedMemory);

    // Archive old memories
    const archiveStmt = this.db.prepare(`
      UPDATE agent_memories 
      SET metadata = json_insert(metadata, '$.archived', true),
          importance = importance * 0.5
      WHERE id = ?
    `);

    memories.forEach(m => archiveStmt.run(m.id));

    console.log(`[Memory] Consolidated ${memories.length} memories into ${newId}`);
    return newId;
  }

  /**
   * Decay memory importance over time - implements forgetting curve
   * Run weekly to gradually reduce importance of unused memories
   */
  runDecay(): void {
    console.log('[Memory] Running memory decay...');
    
    this.db.exec(`
      UPDATE agent_memories 
      SET importance = importance * 0.95
      WHERE lastAccessedAt < datetime('now', '-30 days')
        AND importance > 0.1
    `);

    // Delete very low importance memories
    this.db.exec(`
      DELETE FROM agent_memories 
      WHERE importance < 0.05 
        AND accessCount = 0
        AND datetime(createdAt) < datetime('now', '-90 days')
    `);
  }

  /**
   * Start automatic memory maintenance
   */
  startMaintenance() {
    // Run decay weekly
    this.decayInterval = setInterval(() => {
      this.runDecay();
    }, 7 * 24 * 60 * 60 * 1000); // 1 week

    // Run consolidation daily
    setInterval(() => {
      this.consolidateMemories();
    }, 24 * 60 * 60 * 1000); // 1 day

    console.log('[Memory] Maintenance started (decay: weekly, consolidation: daily)');
  }

  /**
   * Stop maintenance interval
   */
  stopMaintenance() {
    if (this.decayInterval) {
      clearInterval(this.decayInterval);
      this.decayInterval = null;
    }
    console.log('[Memory] Maintenance stopped');
  }

  /**
   * Helper: Parse database row to Memory object
   */
  private parseMemoryRow(row: any): Memory {
    return {
      id: row.id,
      type: row.type,
      content: row.content,
      metadata: typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata,
      embedding: row.embedding ? JSON.parse(row.embedding) : undefined,
      createdAt: row.createdAt,
      lastAccessedAt: row.lastAccessedAt,
      accessCount: row.accessCount
    };
  }

  /**
   * Helper: Calculate cosine similarity between two vectors
   */
  private cosineSimilarity(a: number[], b: number[]): number {
    const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
    const magnitudeA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
    const magnitudeB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
    return dotProduct / (magnitudeA * magnitudeB);
  }

  /**
   * Export memory statistics
   */
  getStats(): { total: number; byType: any; byCase: any } {
    const total = this.db.prepare('SELECT COUNT(*) as count FROM agent_memories').get() as any;
    
    const byType = this.db.prepare(`
      SELECT type, COUNT(*) as count, AVG(importance) as avgImportance
      FROM agent_memories 
      GROUP BY type
    `).all() as any[];

    const byCase = this.db.prepare(`
      SELECT metadata->>'$.caseId' as caseId, COUNT(*) as count
      FROM agent_memories 
      WHERE metadata->>'$.caseId' IS NOT NULL
      GROUP BY metadata->>'$.caseId'
      ORDER BY count DESC
      LIMIT 10
    `).all() as any[];

    return {
      total: total.count,
      byType: Object.fromEntries(byType.map(r => [r.type, { count: r.count, avgImportance: r.avgImportance }])),
      byCase: Object.fromEntries(byCase.map(r => [r.caseId, r.count]))
    };
  }
}
