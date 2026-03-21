import { Database } from 'better-sqlite3';

export interface VectorResult {
  memory_id: string;
  distance: number;
  similarity: number;
}

/**
 * Vector Store for semantic search
 * Uses SQLite's vec0 extension for efficient similarity search
 */
export class VectorStore {
  private db: Database;

  constructor(db: Database) {
    this.db = db;
    this.initialize();
  }

  /**
   * Initialize vector extension
   */
  private initialize() {
    // Enable vector extension
    this.db.exec(`
      -- Load sqlite-vec extension if available
      SELECT CASE 
        WHEN name = 'sqlite_vec' THEN 1 
        ELSE 0 
      END as has_vec
      FROM sqlite_master 
      WHERE type='extension';
    `);
  }

  /**
   * Insert a vector into the index
   */
  insert(table: string, id: string, vector: number[]): void {
    try {
      const stmt = this.db.prepare(`
        INSERT INTO ${table} (memory_id, embedding)
        VALUES (?, ?)
      `);

      stmt.run(id, JSON.stringify(vector));
    } catch (error: any) {
      console.error(`[VectorStore] Insert error: ${error.message}`);
      throw error;
    }
  }

  /**
   * Search for similar vectors
   * Returns results ordered by similarity (highest first)
   */
  search(table: string, queryVector: number[], limit: number = 10): VectorResult[] {
    try {
      // Use vec_distance_cosine for similarity search
      const stmt = this.db.prepare(`
        SELECT 
          memory_id,
          vec_distance_cosine(embedding, ?) as distance
        FROM ${table}
        ORDER BY distance ASC
        LIMIT ?
      `);

      const results = stmt.all(JSON.stringify(queryVector), limit) as any[];

      // Convert distance to similarity (1 - distance)
      return results.map(r => ({
        memory_id: r.memory_id,
        distance: r.distance,
        similarity: 1 - r.distance
      }));
    } catch (error: any) {
      console.error(`[VectorStore] Search error: ${error.message}`);
      
      // Fallback: simple cosine similarity without vec extension
      return this.fallbackSearch(queryVector, limit);
    }
  }

  /**
   * Fallback search if vec extension is not available
   * Loads all vectors and computes cosine similarity in memory
   */
  private fallbackSearch(queryVector: number[], limit: number): VectorResult[] {
    const stmt = this.db.prepare('SELECT memory_id, embedding FROM memory_vectors');
    const rows = stmt.all() as any[];

    const results: Array<{ memory_id: string; similarity: number }> = [];

    for (const row of rows) {
      const vector = JSON.parse(row.embedding);
      const similarity = this.cosineSimilarity(queryVector, vector);
      
      if (similarity > 0) {
        results.push({
          memory_id: row.memory_id,
          similarity
        });
      }
    }

    // Sort by similarity descending and limit
    return results
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit)
      .map(r => ({
        memory_id: r.memory_id,
        distance: 1 - r.similarity,
        similarity: r.similarity
      }));
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  private cosineSimilarity(a: number[], b: number[]): number {
    const dotProduct = a.reduce((sum, val, i) => {
      if (i < b.length) {
        return sum + val * b[i];
      }
      return sum;
    }, 0);

    const magnitudeA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
    const magnitudeB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));

    if (magnitudeA === 0 || magnitudeB === 0) {
      return 0;
    }

    return dotProduct / (magnitudeA * magnitudeB);
  }

  /**
   * Delete a vector from the index
   */
  delete(table: string, id: string): void {
    const stmt = this.db.prepare(`DELETE FROM ${table} WHERE memory_id = ?`);
    stmt.run(id);
  }

  /**
   * Clear all vectors from the index
   */
  clear(table: string): void {
    this.db.exec(`DELETE FROM ${table}`);
  }

  /**
   * Get vector statistics
   */
  getStats(table: string): { count: number; dimensions?: number } {
    const countStmt = this.db.prepare(`SELECT COUNT(*) as count FROM ${table}`);
    const count = countStmt.get() as any;

    // Try to get dimension from first vector
    let dimensions: number | undefined;
    try {
      const sample = this.db.prepare(`SELECT embedding FROM ${table} LIMIT 1`).get() as any;
      if (sample && sample.embedding) {
        const vector = JSON.parse(sample.embedding);
        dimensions = Array.isArray(vector) ? vector.length : undefined;
      }
    } catch {
      // Ignore
    }

    return {
      count: count.count,
      dimensions
    };
  }
}
