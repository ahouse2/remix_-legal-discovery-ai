/**
 * Bootstrap Service - One-click startup with automated verification
 * Handles database initialization, dependency checks, and system health validation
 */

import db, { swarmDB } from './db.js';
import { getSession } from './neo4j.js';
import fs from 'fs';
import path from 'path';

export interface BootstrapReport {
  success: boolean;
  timestamp: string;
  checks: {
    sqlite: CheckResult;
    neo4j: CheckResult;
    dataDirectory: CheckResult;
    environment: CheckResult;
  };
  warnings: string[];
  recommendations: string[];
}

interface CheckResult {
  status: 'ok' | 'warning' | 'error';
  message: string;
  details?: any;
}

async function checkSQLite(): Promise<CheckResult> {
  try {
    // Test database connection
    const result = db.prepare('SELECT 1 as test').get() as any;
    if (result.test !== 1) {
      throw new Error('SQLite query returned unexpected result');
    }

    // Verify all required tables exist
    const tables = [
      'users', 'settings', 'files', 'entities', 'relationships', 
      'events', 'cases', 'tokens', 'swarm_tasks', 'swarm_workers',
      'rate_limits', 'convergence_state', 'processing_queue'
    ];

    const missingTables: string[] = [];
    for (const table of tables) {
      const exists = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name=?
      `).get(table);
      
      if (!exists) {
        missingTables.push(table);
      }
    }

    if (missingTables.length > 0) {
      return {
        status: 'error',
        message: `Missing tables: ${missingTables.join(', ')}`,
        details: { missingTables }
      };
    }

    // Check indexes on swarm_tasks
    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='swarm_tasks'").all();
    
    return {
      status: 'ok',
      message: 'SQLite database is healthy',
      details: {
        tables: tables.length,
        indexes: indexes.length
      }
    };
  } catch (error: any) {
    return {
      status: 'error',
      message: `SQLite check failed: ${error.message}`,
      details: { error: error.message }
    };
  }
}

async function checkNeo4j(): Promise<CheckResult> {
  try {
    const session = getSession();
    if (!session) {
      return {
        status: 'warning',
        message: 'Neo4j session not available',
        details: { connected: false }
      };
    }

    // Test Neo4j connection with a simple query
    const result = await session.run('RETURN 1 as test');
    
    if (result.records[0]?.get('test')?.toNumber() !== 1) {
      throw new Error('Neo4j query returned unexpected result');
    }

    // Count nodes
    const countResult = await session.run(`
      MATCH (n:Entity {ownerId: 'local-user'})
      RETURN count(n) as entityCount
    `);

    const entityCount = countResult.records[0]?.get('entityCount')?.toNumber() || 0;

    await session.close();

    return {
      status: 'ok',
      message: 'Neo4j connection successful',
      details: {
        connected: true,
        entityCount
      }
    };
  } catch (error: any) {
    return {
      status: 'warning',
      message: `Neo4j not fully configured: ${error.message}`,
      details: { 
        connected: false,
        error: error.message,
        note: 'Application will work in SQLite-only mode'
      }
    };
  }
}

function checkDataDirectory(): Promise<CheckResult> {
  try {
    const dataDir = path.join(process.cwd(), 'data');
    
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    // Check if directory is writable
    const testFile = path.join(dataDir, '.write-test');
    fs.writeFileSync(testFile, 'test');
    fs.unlinkSync(testFile);

    // Check database file size
    const dbPath = path.join(dataDir, 'app.db');
    let dbSize = 0;
    if (fs.existsSync(dbPath)) {
      const stats = fs.statSync(dbPath);
      dbSize = stats.size;
    }

    return {
      status: 'ok',
      message: 'Data directory is accessible',
      details: {
        path: dataDir,
        databaseSize: dbSize,
        writable: true
      }
    };
  } catch (error: any) {
    return {
      status: 'error',
      message: `Data directory check failed: ${error.message}`,
      details: { error: error.message }
    };
  }
}

function checkEnvironment(): Promise<CheckResult> {
  const warnings: string[] = [];
  const missing: string[] = [];

  // Check required environment variables
  const required = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];
  for (const envVar of required) {
    if (!process.env[envVar]) {
      missing.push(envVar);
    }
  }

  // Check optional but recommended
  const recommended = ['GEMINI_API_KEY', 'OPENROUTER_API_KEY', 'OLLAMA_BASE_URL'];
  for (const envVar of recommended) {
    if (!process.env[envVar]) {
      warnings.push(`${envVar} not set - some AI features may be limited`);
    }
  }

  if (missing.length > 0) {
    return {
      status: 'warning',
      message: `${missing.length} required environment variable(s) missing`,
      details: { missing, warnings }
    };
  }

  return {
    status: 'ok',
    message: 'Environment configuration valid',
    details: {
      warnings: warnings.length > 0 ? warnings : undefined
    }
  };
}

async function initializeDefaultData() {
  // Ensure default user settings exist
  const existingSettings = db.prepare('SELECT * FROM settings WHERE uid = ?').get('local-user');
  
  if (!existingSettings) {
    db.prepare(`
      INSERT INTO settings (uid, llmProvider, updatedAt)
      VALUES ('local-user', 'gemini', datetime('now'))
    `).run();
    console.log('[Bootstrap] Created default user settings');
  }

  // Initialize convergence state if not exists
  const convergenceState = db.prepare('SELECT * FROM convergence_state WHERE id = ?').get('main');
  
  if (!convergenceState) {
    db.prepare(`
      INSERT INTO convergence_state (id, lastSweepAt, entitiesResolved, relationshipsInferred, isConverged, convergenceScore, nextSweepAt, sweepIntervalMinutes, updatedAt)
      VALUES ('main', NULL, 0, 0, 0, 0.0, datetime('now'), 5, datetime('now'))
    `).run();
    console.log('[Bootstrap] Initialized convergence state');
  }

  // Clean up any stale tasks from previous crashes
  const staleCleanup = db.prepare(`
    UPDATE swarm_tasks 
    SET status = 'pending', claimedBy = NULL, startedAt = NULL
    WHERE status IN ('claimed', 'processing') 
    AND updatedAt < datetime('now', '-1 hour')
  `);
  
  const staleResult = staleCleanup.run();
  if (staleResult.changes > 0) {
    console.log(`[Bootstrap] Re-queued ${staleResult.changes} stale tasks`);
  }
}

export async function runBootstrap(): Promise<BootstrapReport> {
  console.log('[Bootstrap] Running startup checks...');
  
  const startTime = Date.now();
  
  const [sqliteCheck, neo4jCheck, dataDirCheck, envCheck] = await Promise.all([
    checkSQLite(),
    checkNeo4j(),
    checkDataDirectory(),
    checkEnvironment()
  ]);

  const warnings: string[] = [];
  const recommendations: string[] = [];

  // Collect warnings
  if (sqliteCheck.status === 'warning') warnings.push(sqliteCheck.message);
  if (neo4jCheck.status === 'warning') warnings.push(neo4jCheck.message);
  if (envCheck.status === 'warning') warnings.push(envCheck.message);
  
  if (envCheck.details?.warnings) {
    warnings.push(...envCheck.details.warnings);
  }

  // Add recommendations
  if (neo4jCheck.status === 'warning') {
    recommendations.push('Configure Neo4j for full knowledge graph capabilities');
  }
  
  if (!process.env.GEMINI_API_KEY && !process.env.OPENROUTER_API_KEY && !process.env.OLLAMA_BASE_URL) {
    recommendations.push('Configure at least one LLM provider (Gemini, OpenRouter, or Ollama) for document analysis');
  }

  // Initialize default data
  await initializeDefaultData();

  const report: BootstrapReport = {
    success: sqliteCheck.status === 'ok' && dataDirCheck.status === 'ok',
    timestamp: new Date().toISOString(),
    checks: {
      sqlite: sqliteCheck,
      neo4j: neo4jCheck,
      dataDirectory: dataDirCheck,
      environment: envCheck
    },
    warnings,
    recommendations
  };

  const duration = Date.now() - startTime;
  console.log(`[Bootstrap] Completed in ${duration}ms`, {
    success: report.success,
    warnings: warnings.length,
    recommendations: recommendations.length
  });

  return report;
}

export async function getSystemHealth(): Promise<{
  overall: 'healthy' | 'degraded' | 'unhealthy';
  services: Record<string, CheckResult>;
  uptime: number;
}> {
  const [sqliteCheck, neo4jCheck, dataDirCheck] = await Promise.all([
    checkSQLite(),
    checkNeo4j(),
    checkDataDirectory()
  ]);

  const services = {
    sqlite: sqliteCheck,
    neo4j: neo4jCheck,
    dataDirectory: dataDirCheck
  };

  // Determine overall health
  const hasError = Object.values(services).some(s => s.status === 'error');
  const hasWarning = Object.values(services).some(s => s.status === 'warning');

  const overall = hasError ? 'unhealthy' : hasWarning ? 'degraded' : 'healthy';

  return {
    overall,
    services,
    uptime: process.uptime()
  };
}
