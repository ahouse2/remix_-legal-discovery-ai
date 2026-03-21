/**
 * Agents API Tests
 * Tests for /api/agents endpoint functionality
 */

const BASE_URL = 'http://localhost:3000';

describe('Agents Endpoints', () => {
  describe('GET /api/agents', () => {
    it('should return list of available agents', async () => {
      const response = await fetch(`${BASE_URL}/api/agents`);
      expect(response.status).toBe(200);
      
      const data = await response.json();
      expect(data).toHaveProperty('agents');
      expect(Array.isArray(data.agents)).toBe(true);
      expect(data.agents.length).toBeGreaterThan(0);
    });

    it('should return agent with required properties', async () => {
      const response = await fetch(`${BASE_URL}/api/agents`);
      const data = await response.json();
      
      const firstAgent = data.agents[0];
      expect(firstAgent).toHaveProperty('name');
      expect(firstAgent).toHaveProperty('description');
      expect(firstAgent).toHaveProperty('status');
    });

    it('should include all expected agents', async () => {
      const response = await fetch(`${BASE_URL}/api/agents`);
      const data = await response.json();
      
      const agentNames = data.agents.map((a: any) => a.name);
      expect(agentNames).toContain('Discovery Agent');
      expect(agentNames).toContain('Legal Research Agent');
      expect(agentNames).toContain('Jurisdiction Specialist');
      expect(agentNames).toContain('Case Strategist');
    });
  });

  describe('POST /api/agents/chat', () => {
    it('should reject requests without message', async () => {
      const response = await fetch(`${BASE_URL}/api/agents/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      
      expect(response.status).toBe(400);
    });
  });
});
