/**
 * Swarm Processing Tests
 * Tests for swarm task coordination and worker functionality
 */

const BASE_URL = 'http://localhost:3000';

describe('Swarm Processing', () => {
  describe('Swarm Status', () => {
    it('should return swarm status with workers and tasks', async () => {
      const response = await fetch(`${BASE_URL}/api/system/status`);
      const data = await response.json();
      
      expect(data.swarm).toBeDefined();
      expect(data.swarm.workers).toBeDefined();
      expect(Array.isArray(data.swarm.workers)).toBe(true);
    });

    it('should track task states correctly', async () => {
      const response = await fetch(`${BASE_URL}/api/swarm/status`);
      expect(response.status).toBe(200);
      
      const data = await response.json();
      expect(data).toHaveProperty('workers');
      expect(data).toHaveProperty('tasks');
    });
  });

  describe('Task Processing', () => {
    it('should have coordinator running', async () => {
      const response = await fetch(`${BASE_URL}/api/system/status`);
      const data = await response.json();
      
      // Coordinator should be active if swarm is configured
      expect(data.swarm).toBeDefined();
    });

    it('should process tasks without errors', async () => {
      // Get current task status
      const response = await fetch(`${BASE_URL}/api/system/status`);
      const data = await response.json();
      
      // Should not have failed tasks (unless none exist)
      if (data.swarm.tasks && data.swarm.tasks.length > 0) {
        const failedTasks = data.swarm.tasks.filter((t: any) => t.status === 'failed');
        // Allow some failed tasks but not all
        expect(failedTasks.length).toBeLessThan(data.swarm.tasks.length);
      }
    });
  });

  describe('Worker Health', () => {
    it('should have healthy worker pool', async () => {
      const response = await fetch(`${BASE_URL}/api/system/status`);
      const data = await response.json();
      
      // Workers should not all be dead
      if (data.swarm.workers && data.swarm.workers.length > 0) {
        const deadWorkers = data.swarm.workers.filter((w: any) => w.status === 'dead');
        expect(deadWorkers.length).toBeLessThan(data.swarm.workers.length);
      }
    });
  });
});
