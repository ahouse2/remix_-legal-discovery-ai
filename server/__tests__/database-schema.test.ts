/**
 * Database Schema Tests
 * Verifies table structure, indexes, and migrations
 */

import { describe, it, expect, beforeAll } from '@jest/globals';
import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, '../../data/test-app.db');

describe('Database Schema', () => {
  let db: Database.Database;

  beforeAll(() => {
    // Create test database instance
    db = new Database(DB_PATH);
  });

  describe('Core Tables', () => {
    it('should have files table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='files'").get();
      expect(table).toBeDefined();
    });

    it('should have entities table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='entities'").get();
      expect(table).toBeDefined();
    });

    it('should have relationships table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='relationships'").get();
      expect(table).toBeDefined();
    });

    it('should have events table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='events'").get();
      expect(table).toBeDefined();
    });
  });

  describe('Swarm Tables', () => {
    it('should have swarm_tasks table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='swarm_tasks'").get();
      expect(table).toBeDefined();
    });

    it('should have swarm_workers table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='swarm_workers'").get();
      expect(table).toBeDefined();
    });

    it('swarm_tasks should have claimedAt column', () => {
      const columns = db.prepare("PRAGMA table_info(swarm_tasks)").all() as any[];
      const claimedAtColumn = columns.find(col => col.name === 'claimedAt');
      expect(claimedAtColumn).toBeDefined();
    });
  });

  describe('Refinement Tracking', () => {
    it('should have refinement_log table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='refinement_log'").get();
      expect(table).toBeDefined();
    });

    it('refinement_log should have required columns', () => {
      const columns = db.prepare("PRAGMA table_info(refinement_log)").all() as any[];
      const columnNames = columns.map(col => col.name);

      expect(columnNames).toContain('id');
      expect(columnNames).toContain('timestamp');
      expect(columnNames).toContain('method');
      expect(columnNames).toContain('entitiesRefined');
      expect(columnNames).toContain('relationshipsCreated');
      expect(columnNames).toContain('qualityScoreBefore');
      expect(columnNames).toContain('qualityScoreAfter');
      expect(columnNames).toContain('status');
    });

    it('should have index on refinement_log timestamp', () => {
      const indexes = db.prepare("PRAGMA index_list(refinement_log)").all() as any[];
      const hasTimestampIndex = indexes.some(idx => idx.name === 'idx_refinement_log_timestamp');
      expect(hasTimestampIndex).toBe(true);
    });
  });

  describe('Event Relationship Tables', () => {
    it('should have topics table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='topics'").get();
      expect(table).toBeDefined();
    });

    it('should have legal_theories table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='legal_theories'").get();
      expect(table).toBeDefined();
    });

    it('should have parties table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='parties'").get();
      expect(table).toBeDefined();
    });

    it('should have event_topics junction table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='event_topics'").get();
      expect(table).toBeDefined();
    });

    it('should have event_citations table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='event_citations'").get();
      expect(table).toBeDefined();
    });
  });

  describe('Settings & Tokens', () => {
    it('should have settings table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='settings'").get();
      expect(table).toBeDefined();
    });

    it('should have tokens table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='tokens'").get();
      expect(table).toBeDefined();
    });
  });

  describe('Convergence State', () => {
    it('should have convergence_state table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='convergence_state'").get();
      expect(table).toBeDefined();
    });

    it('should have processing_queue table', () => {
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='processing_queue'").get();
      expect(table).toBeDefined();
    });
  });
});
