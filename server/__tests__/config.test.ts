/**
 * Configuration Module Tests
 * Tests for server/config/index.ts functionality
 */

import { describe, it, expect } from '@jest/globals';
import { validateConfig, getConfig, isReady } from '../config/index.js';

describe('Configuration Module', () => {
  describe('validateConfig()', () => {
    it('should return valid configuration', () => {
      const validation = validateConfig();
      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it('should have required Neo4j credentials', () => {
      const config = getConfig();
      expect(config.neo4jUri).toBeDefined();
      expect(config.neo4jPassword).toBeDefined();
      expect(config.neo4jUri.length).toBeGreaterThan(0);
    });
  });

  describe('getConfig()', () => {
    it('should return configuration object', () => {
      const config = getConfig();
      expect(config).toBeDefined();
      expect(typeof config).toBe('object');
    });

    it('should have LLM provider configured', () => {
      const config = getConfig();
      expect(config.llmProvider).toBeDefined();
      expect(['gemini', 'openrouter', 'ollama']).toContain(config.llmProvider);
    });

    it('should have valid numeric settings', () => {
      const config = getConfig();
      expect(config.maxConcurrentWorkers).toBeGreaterThan(0);
      expect(config.entityResolutionThreshold).toBeGreaterThanOrEqual(0);
      expect(config.entityResolutionThreshold).toBeLessThanOrEqual(1);
    });
  });

  describe('isReady()', () => {
    it('should return true when application is ready', () => {
      const ready = isReady();
      expect(ready).toBe(true);
    });
  });
});
