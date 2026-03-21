import db from './db.js';
import { getDriver } from './neo4j.js';

export interface HealthReport {
  sqlite: {
    status: 'ok' | 'error';
    error?: string;
  };
  neo4j: {
    status: 'ok' | 'error';
    error?: string;
  };
  env: {
    status: 'ok' | 'error' | 'warn';
    missing: string[];
  };
}

export async function getSystemHealth(): Promise<HealthReport> {
  const report: HealthReport = {
    sqlite: { status: 'ok' },
    neo4j: { status: 'ok' },
    env: { status: 'ok', missing: [] },
  };

  // Check SQLite
  try {
    db.prepare('SELECT 1').get();
  } catch (e: any) {
    report.sqlite.status = 'error';
    report.sqlite.error = e.message;
  }

  // Check Neo4j (lazy initialization)
  try {
    const driver = getDriver();
    await driver.verifyConnectivity();
  } catch (e: any) {
    report.neo4j.status = 'error';
    report.neo4j.error = e.message;
  }
  
  // Check Env Vars
  const requiredEnv = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];
  const missing = requiredEnv.filter(v => !process.env[v]);
  if (missing.length > 0) {
    report.env.status = 'warn';
    report.env.missing = missing;
  }

  return report;
}

export async function runBootstrap() {
  console.log('Running system bootstrap...');
  const health = await getSystemHealth();
  const report = {
    success: true,
    warnings: [] as string[],
    recommendations: [] as string[],
  };
  
  if (health.sqlite.status === 'error') {
    report.success = false;
    report.warnings.push(`SQLite connection failed: ${health.sqlite.error}`);
  }
  
  if (health.neo4j.status === 'error') {
    // Neo4j is optional - don't fail bootstrap, just warn
    report.warnings.push(`Neo4j connection failed: ${health.neo4j.error}. Running in SQLite-only mode.`);
    report.recommendations.push('Configure Neo4j for full knowledge graph capabilities (optional).');
  }

  if (health.env.status === 'warn') {
    report.warnings.push(`Missing environment variables: ${health.env.missing.join(', ')}.`);
    report.recommendations.push('Create a .env file based on .env.example and provide the required values.');
  }
  
  // Run database migrations
  try {
    runDatabaseMigrations();
  } catch (e: any) {
    report.warnings.push(`Database migration error: ${e.message}`);
  }

  return report;
}

/**
 * Run database schema migrations for existing databases
 */
function runDatabaseMigrations() {
  // Check if swarm_tasks table has claimedAt column
  const tableInfo = db.pragma("table_info('swarm_tasks')") as any[];
  const hasClaimedAt = tableInfo.some(col => col.name === 'claimedAt');
  
  if (!hasClaimedAt) {
    console.log('[Migration] Adding claimedAt column to swarm_tasks...');
    db.exec('ALTER TABLE swarm_tasks ADD COLUMN claimedAt TEXT');
    console.log('[Migration] ✓ claimedAt column added');
  }
}
