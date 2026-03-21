/**
 * System Integration Tests
 * End-to-end tests for critical user workflows
 */

const BASE_URL = 'http://localhost:3000';

describe('System Integration', () => {
  describe('Application Startup', () => {
    it('should have all background services running', async () => {
      const response = await fetch(`${BASE_URL}/api/system/status`);
      expect(response.status).toBe(200);
      
      const data = await response.json();
      expect(data).toHaveProperty('swarm');
      expect(data).toHaveProperty('convergence');
      expect(data.uptime).toBeGreaterThan(0);
    });

    it('should have swarm coordinator active', async () => {
      const response = await fetch(`${BASE_URL}/api/system/status`);
      const data = await response.json();
      
      expect(data.swarm).toBeDefined();
      // Swarm should be able to process tasks
      expect(data.swarm.workers).toBeDefined();
    });

    it('should have convergence engine running', async () => {
      const response = await fetch(`${BASE_URL}/api/system/status`);
      const data = await response.json();
      
      expect(data.convergence).toBeDefined();
      expect(data.convergence.isConverged).toBeDefined();
      expect(data.convergence.stability).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Database Connectivity', () => {
    it('should have SQLite database connected', async () => {
      const response = await fetch(`${BASE_URL}/api/health`);
      const data = await response.json();
      
      expect(data.checks.sqlite.status).toBe('ok');
    });

    it('should have Neo4j database connected', async () => {
      const response = await fetch(`${BASE_URL}/api/health`);
      const data = await response.json();
      
      expect(data.checks.neo4j).toBeDefined();
      // Neo4j connection might be optional, check if configured
      if (data.checks.neo4j.status !== 'skipped') {
        expect(data.checks.neo4j.status).toBe('ok');
      }
    });
  });

  describe('API Route Availability', () => {
    const requiredEndpoints = [
      '/api/health',
      '/api/health/simple',
      '/api/agents',
      '/api/cases',
      '/api/files',
      '/api/stats',
      '/api/settings/config',
      '/api/events',
      '/api/entities',
      '/api/relationships'
    ];

    requiredEndpoints.forEach(endpoint => {
      it(`should respond to ${endpoint}`, async () => {
        const response = await fetch(`${BASE_URL}${endpoint}`);
        // Should not return 404 or 500
        expect(response.status).not.toBe(404);
        expect(response.status).not.toBe(500);
      });
    });
  });

  describe('Error Handling', () => {
    it('should return 404 for non-existent routes', async () => {
      const response = await fetch(`${BASE_URL}/api/nonexistent-endpoint`);
      expect(response.status).toBe(404);
    });

    it('should return proper error format', async () => {
      const response = await fetch(`${BASE_URL}/api/nonexistent`);
      const data = await response.json();
      
      expect(data).toHaveProperty('error');
      expect(data.error).toHaveProperty('message');
      expect(data.error.statusCode).toBe(404);
    });
  });

  describe('Model Configuration', () => {
    it('should use valid Gemini model name', async () => {
      const response = await fetch(`${BASE_URL}/api/settings/config`);
      const data = await response.json();
      
      const model = data.geminiModel;
      // Should not contain invalid model names
      expect(model).not.toContain('gemini-3.1');
      expect(model).not.toContain('flash-lite-preview');
      // Should contain valid model identifier
      expect(model).toContain('gemini');
    });
  });
});
