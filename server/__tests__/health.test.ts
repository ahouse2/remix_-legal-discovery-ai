/**
 * Health Endpoint Tests
 * Tests for /api/health endpoint functionality
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';

const BASE_URL = 'http://localhost:3000';

describe('Health Endpoints', () => {
  it('GET /api/health should return comprehensive health status', async () => {
    const response = await fetch(`${BASE_URL}/api/health`);
    expect(response.status).toBe(200);
    
    const data = await response.json();
    expect(data).toHaveProperty('status');
    expect(data).toHaveProperty('timestamp');
    expect(data).toHaveProperty('checks');
    expect(data.checks).toHaveProperty('sqlite');
    expect(data.checks.sqlite.status).toBe('ok');
  });

  it('GET /api/health/simple should return quick status', async () => {
    const response = await fetch(`${BASE_URL}/api/health/simple`);
    expect(response.status).toBe(200);
    
    const data = await response.json();
    expect(data.status).toBe('ok');
  });

  it('GET /api/health/ready should return readiness status', async () => {
    const response = await fetch(`${BASE_URL}/api/health/ready`);
    expect(response.status).toBe(200);
  });

  it('GET /api/health/live should return liveness status', async () => {
    const response = await fetch(`${BASE_URL}/api/health/live`);
    expect(response.status).toBe(200);
  });
});
