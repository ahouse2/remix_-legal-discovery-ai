/**
 * Health Check Endpoint
 * 
 * Provides comprehensive system health status including:
 * - SQLite database connection
 * - Neo4j graph database connection
 * - LLM provider availability
 * - Swarm coordinator status
 */

import express from 'express';
import db, { swarmDB } from '../services/db.js';
import { getSession, closeDriver } from '../services/neo4j.js';
import { GoogleGenAI } from '@google/genai';
import { Ollama } from 'ollama';
import { getSwarmStatus } from '../services/swarm/coordinator.js';
import { getConvergenceStatus } from '../services/convergence/convergence-controller.js';

const router = express.Router();

interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  checks: {
    sqlite: ComponentHealth;
    neo4j: ComponentHealth;
    llmProvider: ComponentHealth;
    swarm: ComponentHealth;
    convergence: ComponentHealth;
  };
}

interface ComponentHealth {
  status: 'ok' | 'warning' | 'error';
  message?: string;
  latency?: number;
  details?: any;
}

// GET /api/health
// Comprehensive health check
router.get('/', async (req: any, res) => {
  const startTime = Date.now();
  
  try {
    const health: HealthStatus = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      checks: {
        sqlite: await checkSqlite(),
        neo4j: await checkNeo4j(),
        llmProvider: await checkLLMProvider(),
        swarm: await checkSwarm(),
        convergence: await checkConvergence()
      }
    };
    
    // Determine overall health status
    const statuses = Object.values(health.checks).map(c => c.status);
    if (statuses.includes('error')) {
      health.status = 'unhealthy';
    } else if (statuses.includes('warning')) {
      health.status = 'degraded';
    }
    
    const responseTime = Date.now() - startTime;
    
    res.json({
      ...health,
      responseTime: `${responseTime}ms`
    });
    
  } catch (error: any) {
    console.error('[Health] Error checking system health:', error.message);
    res.status(500).json({
      status: 'unhealthy',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// GET /api/health/simple
// Quick health check (SQLite only)
router.get('/simple', (req: any, res) => {
  try {
    const stmt = db.prepare('SELECT 1 as health');
    const result = stmt.get() as any;
    
    if (result.health === 1) {
      res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
      });
    } else {
      throw new Error('SQLite health check failed');
    }
  } catch (error: any) {
    res.status(500).json({
      status: 'error',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// GET /api/health/ready
// Kubernetes-style readiness probe
router.get('/ready', async (req: any, res) => {
  try {
    // Check critical dependencies only
    const sqliteOk = await checkSqliteQuick();
    const neo4jOk = await checkNeo4jQuick();
    
    if (sqliteOk && neo4jOk) {
      res.json({ status: 'ready' });
    } else {
      res.status(503).json({ 
        status: 'not_ready',
        issues: {
          sqlite: sqliteOk ? 'ok' : 'error',
          neo4j: neo4jOk ? 'ok' : 'error'
        }
      });
    }
  } catch (error: any) {
    res.status(503).json({ 
      status: 'not_ready',
      error: error.message
    });
  }
});

// GET /api/health/live
// Kubernetes-style liveness probe
router.get('/live', (req: any, res) => {
  // Simple check - if we can respond, we're alive
  res.json({ status: 'alive', timestamp: new Date().toISOString() });
});

// Health check implementations
async function checkSqlite(): Promise<ComponentHealth> {
  const start = Date.now();
  try {
    const stmt = db.prepare('SELECT COUNT(*) as count FROM files');
    const result = stmt.get() as any;
    const latency = Date.now() - start;
    
    return {
      status: 'ok',
      message: 'SQLite connection healthy',
      latency,
      details: { fileCount: result.count }
    };
  } catch (error: any) {
    return {
      status: 'error',
      message: `SQLite error: ${error.message}`,
      latency: Date.now() - start
    };
  }
}

async function checkSqliteQuick(): Promise<boolean> {
  try {
    const stmt = db.prepare('SELECT 1 as health');
    const result = stmt.get() as any;
    return result.health === 1;
  } catch {
    return false;
  }
}

async function checkNeo4j(): Promise<ComponentHealth> {
  const start = Date.now();
  try {
    const session = getSession();
    const result = await session.run('RETURN 1 AS health');
    await session.close();
    const latency = Date.now() - start;
    
    return {
      status: 'ok',
      message: 'Neo4j connection healthy',
      latency,
      details: { uri: process.env.NEO4J_URI || 'bolt://localhost:7687' }
    };
  } catch (error: any) {
    return {
      status: 'warning',
      message: `Neo4j connection failed: ${error.message}`,
      latency: Date.now() - start,
      details: { note: 'Neo4j is optional for basic functionality' }
    };
  }
}

async function checkNeo4jQuick(): Promise<boolean> {
  try {
    const session = getSession();
    const result = await session.run('RETURN 1 AS health');
    await session.close();
    return true;
  } catch {
    // Neo4j is optional, so return true even if it fails
    return true;
  }
}

async function checkLLMProvider(): Promise<ComponentHealth> {
  const start = Date.now();
  const provider = process.env.LLM_PROVIDER || 'gemini';
  
  try {
    if (provider === 'gemini') {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return {
          status: 'warning',
          message: 'Gemini API key not configured',
          latency: Date.now() - start,
          details: { provider: 'gemini', configured: false }
        };
      }
      
      // Quick model list check
      const ai = new GoogleGenAI({ apiKey });
      await ai.models.list();
      
      return {
        status: 'ok',
        message: 'Gemini API accessible',
        latency: Date.now() - start,
        details: { provider: 'gemini', model: process.env.GEMINI_MODEL || 'gemini-2.0-flash-lite-preview' }
      };
    } else if (provider === 'openrouter') {
      const apiKey = process.env.OPENROUTER_API_KEY;
      if (!apiKey) {
        return {
          status: 'warning',
          message: 'OpenRouter API key not configured',
          latency: Date.now() - start,
          details: { provider: 'openrouter', configured: false }
        };
      }
      
      // Quick models endpoint check
      const response = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { 'Authorization': `Bearer ${apiKey}` }
      });
      
      if (!response.ok) {
        throw new Error(`OpenRouter API returned ${response.status}`);
      }
      
      return {
        status: 'ok',
        message: 'OpenRouter API accessible',
        latency: Date.now() - start,
        details: { provider: 'openrouter', model: process.env.OPENROUTER_MODEL || 'google/gemini-2.0-flash-001' }
      };
    } else if (provider === 'ollama') {
      const ollama = new Ollama({ host: process.env.OLLAMA_BASE_URL || 'http://localhost:11434' });
      await ollama.list();
      
      return {
        status: 'ok',
        message: 'Ollama service accessible',
        latency: Date.now() - start,
        details: { provider: 'ollama', baseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434' }
      };
    }
    
    return {
      status: 'warning',
      message: `Unknown LLM provider: ${provider}`,
      latency: Date.now() - start
    };
  } catch (error: any) {
    return {
      status: 'warning',
      message: `LLM provider check failed: ${error.message}`,
      latency: Date.now() - start,
      details: { provider, note: 'May affect document analysis and AI features' }
    };
  }
}

async function checkSwarm(): Promise<ComponentHealth> {
  try {
    const status = await getSwarmStatus();
    const activeWorkers = (status.workers || []).filter((w: any) => w.status !== 'dead').length;
    const pendingTasks = (status.tasks || []).find((t: any) => t.status === 'pending')?.count || 0;
    
    return {
      status: activeWorkers > 0 ? 'ok' : 'warning',
      message: activeWorkers > 0 ? `Swarm active with ${activeWorkers} workers` : 'No active swarm workers',
      details: {
        activeWorkers,
        pendingTasks,
        totalTasks: (status.tasks || []).reduce((sum: number, t: any) => sum + (t.count || 0), 0)
      }
    };
  } catch (error: any) {
    return {
      status: 'warning',
      message: `Swarm status check failed: ${error.message}`,
      details: { note: 'Swarm is optional for batch processing' }
    };
  }
}

async function checkConvergence(): Promise<ComponentHealth> {
  try {
    const status = await getConvergenceStatus();
    const isConverged = status.isConverged || false;
    const score = status.stability || 0;
    
    return {
      status: isConverged ? 'ok' : 'warning',
      message: isConverged ? 'Graph converged' : `Convergence in progress (score: ${score})`,
      details: {
        isConverged,
        convergenceScore: score,
        entitiesResolved: status.totalEntitiesResolved || 0,
        relationshipsInferred: status.totalRelationshipsInferred || 0
      }
    };
  } catch (error: any) {
    return {
      status: 'warning',
      message: `Convergence status check failed: ${error.message}`,
      details: { note: 'Convergence engine is optional' }
    };
  }
}

export default router;
