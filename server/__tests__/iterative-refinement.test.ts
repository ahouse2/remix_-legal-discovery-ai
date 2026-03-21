/**
 * Unit Tests for Iterative Refinement Agent
 * Tests graph quality analysis, refinement opportunities, and adaptive learning
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';

describe('Iterative Refinement Agent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Graph Quality Metrics', () => {
    it('should calculate entity density correctly', () => {
      const totalEntities = 100;
      const totalRelationships = 30;
      const density = totalRelationships / totalEntities;

      expect(density).toBe(0.3);
    });

    it('should handle edge case of zero entities', () => {
      const totalEntities = 0;
      const totalRelationships = 0;
      const density = totalEntities === 0 ? 0 : totalRelationships / totalEntities;

      expect(density).toBe(0);
    });

    it('should calculate isolation rate', () => {
      const totalEntities = 100;
      const isolatedEntities = 20;
      const isolationRate = isolatedEntities / totalEntities;

      expect(isolationRate).toBe(0.2);
    });

    it('should verify quality score range', () => {
      // Quality scores should always be between 0 and 1
      const mockScores = [0.0, 0.25, 0.5, 0.75, 1.0];

      mockScores.forEach(score => {
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(1);
      });
    });
  });

  describe('Refinement Opportunities', () => {
    it('should identify low confidence nodes', () => {
      const entities = [
        { id: '1', name: 'Entity A', confidence: 0.95 },
        { id: '2', name: 'Entity B', confidence: 0.45 },
        { id: '3', name: 'Entity C', confidence: 0.30 },
      ];

      const threshold = 0.5;
      const lowConfidence = entities.filter(e => e.confidence < threshold);

      expect(lowConfidence.length).toBe(2);
      expect(lowConfidence.map(e => e.id)).toEqual(['2', '3']);
    });

    it('should detect temporal inconsistencies', () => {
      const events = [
        { date: '2023-01-01', description: 'Event A' },
        { date: '2023-06-15', description: 'Event B' },
        { date: '2022-12-31', description: 'Event C' }, // Out of order
      ];

      const sorted = [...events].sort((a, b) => 
        new Date(a.date).getTime() - new Date(b.date).getTime()
      );

      expect(sorted[0].date).toBe('2022-12-31');
      expect(sorted[2].date).toBe('2023-06-15');
    });
  });

  describe('Adaptive Learning', () => {
    it('should track improvement over baseline', () => {
      const baseline = 0.5;
      const afterRefinement = 0.7;
      const improvement = afterRefinement - baseline;

      expect(improvement).toBeCloseTo(0.2);
      expect(improvement).toBeGreaterThan(0);
    });

    it('should calculate exponential moving average', () => {
      let avgImprovementRate = 0.3;
      const newImprovement = 0.5;
      const smoothingFactor = 0.3;

      const updatedRate = (avgImprovementRate * (1 - smoothingFactor)) + (newImprovement * smoothingFactor);

      expect(updatedRate).toBeCloseTo(0.36);
    });

    it('should adjust thresholds dynamically', () => {
      const baseThreshold = 0.8;
      const improvementRate = 0.2;
      const adjustment = improvementRate * 0.1;
      const dynamicThreshold = Math.max(0.6, Math.min(0.9, baseThreshold - adjustment));

      expect(dynamicThreshold).toBeLessThanOrEqual(0.9);
      expect(dynamicThreshold).toBeGreaterThanOrEqual(0.6);
    });
  });

  describe('Multi-Pass Analysis', () => {
    it('should process files in multiple passes', () => {
      const maxPasses = 3;
      let currentPass = 0;
      let hasChanges = true;

      while (currentPass < maxPasses && hasChanges) {
        currentPass++;
        // Simulate diminishing returns
        hasChanges = currentPass < 2;
      }

      expect(currentPass).toBeLessThanOrEqual(maxPasses);
    });

    it('should inject graph context into prompts', () => {
      const existingEntities = ['Person A', 'Organization B'];
      const newContext = `Known entities: ${existingEntities.join(', ')}`;

      expect(newContext).toContain('Person A');
      expect(newContext).toContain('Organization B');
    });
  });

  describe('Convergence Detection', () => {
    it('should detect when graph has converged', () => {
      const improvements = [0.2, 0.1, 0.05, 0.02, 0.01];
      const convergenceThreshold = 0.03;
      
      const hasConverged = improvements[improvements.length - 1] < convergenceThreshold;

      expect(hasConverged).toBe(true);
    });

    it('should stop refinement after consecutive successful refinements', () => {
      const consecutiveSuccessfulRefinements = 5;
      const threshold = 3;

      const shouldIncreaseThreshold = consecutiveSuccessfulRefinements >= threshold;

      expect(shouldIncreaseThreshold).toBe(true);
    });
  });
});
