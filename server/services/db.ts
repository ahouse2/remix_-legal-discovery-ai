import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const dbPath = path.join(process.cwd(), 'data');
if (!fs.existsSync(dbPath)) {
  fs.mkdirSync(dbPath, { recursive: true });
}

const db = new Database(path.join(dbPath, 'app.db'));

// Initialize tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    passwordHash TEXT,
    createdAt TEXT
  );

  CREATE TABLE IF NOT EXISTS settings (
    uid TEXT PRIMARY KEY,
    llmProvider TEXT,
    ollamaModel TEXT,
    ollamaBaseUrl TEXT,
    openRouterModel TEXT,
    geminiModel TEXT,
    openRouterApiKey TEXT,
    geminiApiKey TEXT,
    neo4jUri TEXT,
    neo4jUser TEXT,
    neo4jPassword TEXT,
    maxConcurrentWorkers INTEGER DEFAULT 4,
    workerHeartbeatInterval INTEGER DEFAULT 10,
    convergenceSweepInterval INTEGER DEFAULT 5,
    autoRunConvergence INTEGER DEFAULT 1,
    entityResolutionThreshold REAL DEFAULT 0.85,
    inferenceMinConfidence REAL DEFAULT 0.6,
    updatedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    name TEXT,
    mimeType TEXT,
    summary TEXT,
    topics TEXT, -- JSON array
    embedding TEXT, -- JSON array
    ownerId TEXT DEFAULT 'local-user',
    caseId TEXT,
    processed INTEGER DEFAULT 0,
    createdAt TEXT,
    size TEXT,
    webViewLink TEXT,
    thumbnailLink TEXT,
    driveId TEXT,
    fileHash TEXT,
    originalContent BLOB
  );

  CREATE TABLE IF NOT EXISTS entities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    type TEXT,
    description TEXT,
    properties TEXT, -- JSON object
    fileId TEXT,
    ownerId TEXT DEFAULT 'local-user',
    caseId TEXT,
    source TEXT,
    link TEXT
  );

  CREATE TABLE IF NOT EXISTS relationships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sourceEntity TEXT,
    targetEntity TEXT,
    type TEXT,
    description TEXT,
    fileId TEXT,
    ownerId TEXT DEFAULT 'local-user',
    caseId TEXT
  );

  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT,
    description TEXT,
    fileId TEXT,
    ownerId TEXT DEFAULT 'local-user',
    caseId TEXT,
    type TEXT,
    involvedEntities TEXT -- JSON array
  );

  -- Event relationship tables for timeline
  CREATE TABLE IF NOT EXISTS topics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE,
    description TEXT,
    ownerId TEXT DEFAULT 'local-user'
  );

  CREATE TABLE IF NOT EXISTS legal_theories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE,
    description TEXT,
    ownerId TEXT DEFAULT 'local-user'
  );

  CREATE TABLE IF NOT EXISTS parties (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE,
    role TEXT,
    ownerId TEXT DEFAULT 'local-user'
  );

  CREATE TABLE IF NOT EXISTS event_topics (
    event_id INTEGER,
    topic_id INTEGER,
    PRIMARY KEY (event_id, topic_id),
    FOREIGN KEY (event_id) REFERENCES events(id),
    FOREIGN KEY (topic_id) REFERENCES topics(id)
  );

  CREATE TABLE IF NOT EXISTS event_legal_theories (
    event_id INTEGER,
    theory_id INTEGER,
    PRIMARY KEY (event_id, theory_id),
    FOREIGN KEY (event_id) REFERENCES events(id),
    FOREIGN KEY (theory_id) REFERENCES legal_theories(id)
  );

  CREATE TABLE IF NOT EXISTS event_parties (
    event_id INTEGER,
    party_id INTEGER,
    PRIMARY KEY (event_id, party_id),
    FOREIGN KEY (event_id) REFERENCES events(id),
    FOREIGN KEY (party_id) REFERENCES parties(id)
  );

  CREATE TABLE IF NOT EXISTS event_citations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER,
    document_id TEXT,
    document_name TEXT,
    document_type TEXT,
    page_number INTEGER,
    FOREIGN KEY (event_id) REFERENCES events(id),
    FOREIGN KEY (document_id) REFERENCES files(id)
  );

  CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    name TEXT,
    description TEXT,
    status TEXT,
    ownerId TEXT DEFAULT 'local-user',
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS tokens (
    uid TEXT PRIMARY KEY,
    access_token TEXT,
    refresh_token TEXT,
    scope TEXT,
    token_type TEXT,
    expiry_date INTEGER,
    createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
    updatedAt TEXT DEFAULT CURRENT_TIMESTAMP
  );
  
  -- Enhanced Swarm Coordination Tables
  CREATE TABLE IF NOT EXISTS swarm_tasks (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL, -- classify, extract, vision, embed, synthesize
    parentId TEXT, -- parent task ID for chunked processing
    fileId TEXT NOT NULL,
    caseId TEXT,
    chunkIndex INTEGER DEFAULT 0, -- which chunk this task processes
    totalChunks INTEGER DEFAULT 1, -- total number of chunks
    payload TEXT, -- JSON parameters specific to task type
    status TEXT DEFAULT 'pending', -- pending, claimed, processing, completed, failed, cancelled
    claimedBy TEXT, -- worker ID that claimed this task
    claimedAt TEXT, -- when task was claimed
    result TEXT, -- JSON result or error message
    progress INTEGER DEFAULT 0, -- 0-100 progress percentage
    retryCount INTEGER DEFAULT 0,
    maxRetries INTEGER DEFAULT 3,
    priority INTEGER DEFAULT 0, -- higher = more urgent
    startedAt TEXT,
    completedAt TEXT,
    errorMessage TEXT, -- stores detailed error if failed
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_swarm_tasks_status ON swarm_tasks(status);
  CREATE INDEX IF NOT EXISTS idx_swarm_tasks_type ON swarm_tasks(type);
  CREATE INDEX IF NOT EXISTS idx_swarm_tasks_file ON swarm_tasks(fileId);
  CREATE INDEX IF NOT EXISTS idx_swarm_tasks_priority ON swarm_tasks(priority DESC, createdAt ASC);

  CREATE TABLE IF NOT EXISTS swarm_workers (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL, -- classifier, extractor, vision, embedding, synthesizer
    status TEXT DEFAULT 'idle', -- idle, busy, dead
    currentTaskId TEXT,
    lastHeartbeat TEXT,
    tasksCompleted INTEGER DEFAULT 0,
    tasksFailed INTEGER DEFAULT 0,
    registeredAt TEXT NOT NULL
  );

  -- Board of Directors Tables
  CREATE TABLE IF NOT EXISTS board_members (
    id TEXT PRIMARY KEY,
    name TEXT,
    role TEXT, -- Chairman, Skeptic, Visionary, etc.
    personality TEXT, -- JSON prompt/description
    avatar TEXT, -- path to retro avatar
    status TEXT DEFAULT 'active'
  );

  CREATE TABLE IF NOT EXISTS board_meetings (
    id TEXT PRIMARY KEY,
    topic TEXT,
    status TEXT DEFAULT 'scheduled', -- scheduled, in_session, concluded
    startedAt TEXT,
    endedAt TEXT,
    log TEXT -- JSON array of dialogue
  );

  CREATE TABLE IF NOT EXISTS board_proposals (
    id TEXT PRIMARY KEY,
    meetingId TEXT,
    authorId TEXT,
    title TEXT,
    description TEXT,
    status TEXT DEFAULT 'proposed', -- proposed, debating, voting, approved, rejected, vetoed
    votes TEXT -- JSON summary of votes
  );

  CREATE TABLE IF NOT EXISTS board_votes (
    id TEXT PRIMARY KEY,
    proposalId TEXT,
    memberId TEXT,
    vote TEXT, -- AYE, NAY, ABSTAIN
    reasoning TEXT,
    castedAt TEXT
  );

  -- Rate Limiting & Provider State
  CREATE TABLE IF NOT EXISTS rate_limits (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL, -- openai, anthropic, ollama, etc.
    endpoint TEXT, -- specific API endpoint
    requestsRemaining INTEGER DEFAULT 0,
    requestsLimit INTEGER,
    resetAt TEXT, -- when the limit resets
    retryAfter INTEGER, -- seconds to wait before retrying
    isLimited INTEGER DEFAULT 0, -- 1 if currently rate limited
    lastRequestAt TEXT,
    updatedAt TEXT NOT NULL
  );

  -- Convergence Engine State
  CREATE TABLE IF NOT EXISTS convergence_state (
    id TEXT PRIMARY KEY DEFAULT 'main',
    lastSweepAt TEXT,
    entitiesResolved INTEGER DEFAULT 0,
    relationshipsInferred INTEGER DEFAULT 0,
    graphHash TEXT, -- hash of graph state for change detection
    isConverged INTEGER DEFAULT 0, -- 1 if graph is stable
    convergenceScore REAL DEFAULT 0.0, -- 0-1 stability score
    nextSweepAt TEXT,
    sweepIntervalMinutes INTEGER DEFAULT 5,
    updatedAt TEXT NOT NULL
  );

  -- Processing Queue for Batch Operations
  CREATE TABLE IF NOT EXISTS processing_queue (
    id TEXT PRIMARY KEY,
    operation TEXT NOT NULL, -- process_files, run_convergence, sync_graph
    status TEXT DEFAULT 'pending', -- pending, running, completed, failed
    metadata TEXT, -- JSON operation-specific data
    progress INTEGER DEFAULT 0,
    error TEXT,
    startedAt TEXT,
    completedAt TEXT,
    createdAt TEXT NOT NULL
  );

  -- Refinement History Tracking
  CREATE TABLE IF NOT EXISTS refinement_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    method TEXT NOT NULL, -- iterative_refinement, manual, convergence
    fileId TEXT,
    caseId TEXT,
    opportunitiesFound INTEGER DEFAULT 0,
    entitiesRefined INTEGER DEFAULT 0,
    relationshipsCreated INTEGER DEFAULT 0,
    qualityScoreBefore REAL,
    qualityScoreAfter REAL,
    durationMs INTEGER,
    status TEXT DEFAULT 'completed', -- completed, failed
    error TEXT,
    metadata TEXT, -- JSON additional data
    createdAt TEXT NOT NULL
  );
  
  CREATE INDEX IF NOT EXISTS idx_refinement_log_timestamp ON refinement_log(timestamp);
  CREATE INDEX IF NOT EXISTS idx_refinement_log_method ON refinement_log(method);
`);

// Add new columns to existing files table if they don't exist
try {
  db.exec('ALTER TABLE files ADD COLUMN fileHash TEXT;');
} catch (e) {
  // Column might already exist
}
try {
  db.exec('ALTER TABLE files ADD COLUMN originalContent BLOB;');
} catch (e) {
  // Column might already exist
}
try {
  db.exec('ALTER TABLE swarm_tasks ADD COLUMN errorMessage TEXT;');
} catch (e) {
  // Column might already exist
}

// Initialize convergence state if not exists
try {
  db.exec(`
    INSERT OR IGNORE INTO convergence_state (id, lastSweepAt, entitiesResolved, relationshipsInferred, isConverged, convergenceScore, nextSweepAt, sweepIntervalMinutes, updatedAt)
    VALUES ('main', NULL, 0, 0, 0, 0.0, datetime('now'), 5, datetime('now'))
  `);
} catch (e) {
  console.error('Error initializing convergence state:', e);
}

// Swarm Task Helper Functions
export const swarmDB = {
  // Create a new task
  createTask(task: {
    id: string;
    type: string;
    parentId?: string;
    fileId: string;
    caseId?: string;
    chunkIndex?: number;
    totalChunks?: number;
    payload?: any;
    priority?: number;
  }) {
    const stmt = db.prepare(`
      INSERT INTO swarm_tasks (id, type, parentId, fileId, caseId, chunkIndex, totalChunks, payload, priority, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `);
    return stmt.run(
      task.id,
      task.type,
      task.parentId || null,
      task.fileId,
      task.caseId || null,
      task.chunkIndex || 0,
      task.totalChunks || 1,
      JSON.stringify(task.payload || {}),
      task.priority || 0
    );
  },

  // Claim a pending task
  claimTask(taskId: string, workerId: string): boolean {
    const stmt = db.prepare(`
      UPDATE swarm_tasks 
      SET status = 'processing', claimedBy = ?, startedAt = datetime('now'), updatedAt = datetime('now')
      WHERE id = ? AND status = 'pending'
    `);
    const result = stmt.run(workerId, taskId);
    return result.changes > 0;
  },

  // Get next pending task by priority
  getNextTask(role?: string) {
    const stmt = role
      ? db.prepare(`
        SELECT * FROM swarm_tasks 
        WHERE status = 'pending' AND type = ?
        ORDER BY priority DESC, createdAt ASC
        LIMIT 1
      `)
      : db.prepare(`
        SELECT * FROM swarm_tasks 
        WHERE status = 'pending'
        ORDER BY priority DESC, createdAt ASC
        LIMIT 1
      `);
    return stmt.get(role);
  },

  // Complete a task
  completeTask(taskId: string, result: any) {
    const stmt = db.prepare(`
      UPDATE swarm_tasks 
      SET status = 'completed', result = ?, progress = 100, completedAt = datetime('now'), updatedAt = datetime('now')
      WHERE id = ?
    `);
    return stmt.run(JSON.stringify(result), taskId);
  },

  // Fail a task
  failTask(taskId: string, error: string) {
    const stmt = db.prepare(`
      UPDATE swarm_tasks 
      SET status = CASE WHEN retryCount < maxRetries THEN 'pending' ELSE 'failed' END,
          result = ?,
          retryCount = retryCount + 1,
          claimedBy = NULL,
          startedAt = NULL,
          updatedAt = datetime('now')
      WHERE id = ?
    `);
    return stmt.run(JSON.stringify({ error }), taskId);
  },

  // Update task progress
  updateProgress(taskId: string, progress: number) {
    const stmt = db.prepare(`
      UPDATE swarm_tasks 
      SET progress = ?, updatedAt = datetime('now')
      WHERE id = ?
    `);
    return stmt.run(progress, taskId);
  },

  // Get tasks by file ID
  getTasksByFile(fileId: string) {
    const stmt = db.prepare(`
      SELECT * FROM swarm_tasks 
      WHERE fileId = ?
      ORDER BY chunkIndex ASC
    `);
    return stmt.all(fileId);
  },

  // Get pending tasks count
  getPendingTasksCount() {
    const stmt = db.prepare("SELECT COUNT(*) as count FROM swarm_tasks WHERE status = 'pending'");
    return (stmt.get() as any).count;
  },

  // Register a worker
  registerWorker(workerId: string, role: string) {
    const stmt = db.prepare(`
      INSERT OR REPLACE INTO swarm_workers (id, role, status, registeredAt, lastHeartbeat)
      VALUES (?, ?, 'idle', datetime('now'), datetime('now'))
    `);
    return stmt.run(workerId, role);
  },

  // Update worker heartbeat
  updateHeartbeat(workerId: string, status: string = 'idle', currentTaskId?: string) {
    const stmt = db.prepare(`
      UPDATE swarm_workers 
      SET lastHeartbeat = datetime('now'), status = ?, currentTaskId = ?
      WHERE id = ?
    `);
    return stmt.run(status, currentTaskId || null, workerId);
  },

  // Get active workers
  getActiveWorkers(role?: string) {
    if (role) {
      const stmt = db.prepare("SELECT * FROM swarm_workers WHERE role = ? AND status != 'dead'");
      return stmt.all(role);
    } else {
      const stmt = db.prepare("SELECT * FROM swarm_workers WHERE status != 'dead'");
      return stmt.all();
    }
  },

  // Mark dead workers (no heartbeat in 60 seconds)
  cleanupDeadWorkers() {
    const stmt = db.prepare(`
      UPDATE swarm_workers 
      SET status = 'dead', currentTaskId = NULL
      WHERE lastHeartbeat < datetime('now', '-60 seconds') AND status != 'dead'
    `);
    return stmt.run();
  },

  // Rate limiting helpers
  checkRateLimit(provider: string, endpoint?: string): { allowed: boolean; retryAfter?: number } {
    const id = endpoint ? `${provider}:${endpoint}` : provider;
    const row = db.prepare('SELECT * FROM rate_limits WHERE id = ?').get(id) as any;
    
    if (!row) return { allowed: true };
    if (row.isLimited && new Date(row.resetAt) > new Date()) {
      return { allowed: false, retryAfter: Math.ceil((new Date(row.resetAt).getTime() - Date.now()) / 1000) };
    }
    return { allowed: true };
  },

  updateRateLimit(provider: string, remaining: number, limit?: number, resetAt?: Date, retryAfter?: number) {
    const id = provider;
    const stmt = db.prepare(`
      INSERT OR REPLACE INTO rate_limits (id, provider, endpoint, requestsRemaining, requestsLimit, resetAt, retryAfter, isLimited, lastRequestAt, updatedAt)
      VALUES (?, ?, NULL, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `);
    return stmt.run(
      id,
      provider,
      remaining,
      limit || null,
      resetAt ? resetAt.toISOString() : null,
      retryAfter || null,
      remaining <= 0 ? 1 : 0
    );
  },

  // Convergence state helpers
  getConvergenceState() {
    return db.prepare('SELECT * FROM convergence_state WHERE id = ?').get('main') as any;
  },

  updateConvergenceState(updates: {
    entitiesResolved?: number;
    relationshipsInferred?: number;
    graphHash?: string;
    isConverged?: boolean;
    convergenceScore?: number;
    nextSweepAt?: Date;
  }) {
    const current = this.getConvergenceState();
    const stmt = db.prepare(`
      UPDATE convergence_state 
      SET entitiesResolved = COALESCE(?, entitiesResolved),
          relationshipsInferred = COALESCE(?, relationshipsInferred),
          graphHash = COALESCE(?, graphHash),
          isConverged = COALESCE(?, isConverged),
          convergenceScore = COALESCE(?, convergenceScore),
          nextSweepAt = COALESCE(?, nextSweepAt),
          updatedAt = datetime('now')
      WHERE id = 'main'
    `);
    return stmt.run(
      updates.entitiesResolved !== undefined ? (current.entitiesResolved || 0) + updates.entitiesResolved : null,
      updates.relationshipsInferred !== undefined ? (current.relationshipsInferred || 0) + updates.relationshipsInferred : null,
      updates.graphHash || null,
      updates.isConverged !== undefined ? (updates.isConverged ? 1 : 0) : null,
      updates.convergenceScore || null,
      updates.nextSweepAt ? updates.nextSweepAt.toISOString() : null
    );
  },

  // Queue operations
  addToQueue(operation: string, metadata?: any) {
    const id = `queue-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const stmt = db.prepare(`
      INSERT INTO processing_queue (id, operation, metadata, createdAt)
      VALUES (?, ?, ?, datetime('now'))
    `);
    stmt.run(id, operation, JSON.stringify(metadata || {}));
    return id;
  },

  getNextQueuedOperation() {
    return db.prepare("SELECT * FROM processing_queue WHERE status = 'pending' ORDER BY createdAt ASC LIMIT 1").get() as any;
  },

  updateQueueStatus(id: string, status: string, error?: string) {
    const stmt = db.prepare(`
      UPDATE processing_queue 
      SET status = ?, error = ?, completedAt = CASE WHEN ? IN ('completed', 'failed') THEN datetime('now') ELSE NULL END
      WHERE id = ?
    `);
    return stmt.run(status, error || null, status, id);
  }
};

export default db;
