import db from '../db.js';
import { getDriveClientForUser } from '../drive.js';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import mammoth from 'mammoth';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const pdf = require('pdf-parse');

const CHUNK_SIZE = 50000; // ~50k characters per chunk

async function extractText(buffer: Buffer, mimeType: string): Promise<string> {
  try {
    if (mimeType === 'application/pdf') {
      const data = await pdf(buffer);
      return data.text;
    } else if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      const result = await mammoth.extractRawText({ buffer });
      return result.value;
    } else if (mimeType.startsWith('text/') || mimeType === 'application/json' || mimeType === 'application/vnd.google-apps.document') {
      return buffer.toString('utf-8');
    }
  } catch (e) {
    console.error(`Error extracting text from ${mimeType}:`, e);
  }
  return '';
}

export async function queueFileForProcessing(
  fileId: string,
  driveId: string,
  name: string,
  mimeType: string,
  caseId: string,
  uid: string = 'local-user'
) {
  try {
    const drive = await getDriveClientForUser(uid);
    
    // Download file from Drive
    let buffer: Buffer;
    let exportMimeType = mimeType;
    
    if (mimeType === 'application/vnd.google-apps.document') {
      exportMimeType = 'text/plain';
      const response = await drive.files.export({ fileId: driveId, mimeType: exportMimeType }, { responseType: 'arraybuffer' });
      buffer = Buffer.from(response.data as ArrayBuffer);
    } else if (mimeType.includes('application/vnd.google-apps')) {
       // Unsupported other GApps types for now
       throw new Error(`Unsupported Google Workspace document type: ${mimeType}`);
    } else {
      const response = await drive.files.get({ fileId: driveId, alt: 'media' }, { responseType: 'arraybuffer' });
      buffer = Buffer.from(response.data as ArrayBuffer);
    }

    const text = await extractText(buffer, exportMimeType);
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');

    // Update file metadata in SQLite
    db.prepare(`
      UPDATE files SET 
        fileHash = ?, 
        originalContent = ?, 
        processed = 0 
      WHERE id = ?
    `).run(hash, buffer, fileId);

    // Create chunks
    const chunks: string[] = [];
    if (text.length <= CHUNK_SIZE) {
      chunks.push(text);
    } else {
      for (let i = 0; i < text.length; i += CHUNK_SIZE) {
        chunks.push(text.substring(i, i + CHUNK_SIZE));
      }
    }

    const totalChunks = chunks.length;
    const parentId = uuidv4();

    // Insert tasks into TaskBoard
    const stmt = db.prepare(`
      INSERT INTO swarm_tasks (id, type, parentId, fileId, chunkIndex, totalChunks, payload, status, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = new Date().toISOString();
    
    // Add classification task first? 
    // For now, let's just add extraction tasks for each chunk.
    const insertTasks = db.transaction(() => {
      for (let i = 0; i < chunks.length; i++) {
        stmt.run(
          uuidv4(),
          'extraction',
          parentId,
          fileId,
          i,
          totalChunks,
          JSON.stringify({ text: chunks[i], name, mimeType: exportMimeType }),
          'pending',
          now,
          now
        );
      }
    });

    insertTasks();
    console.log(`Queued ${totalChunks} tasks for file: ${name}`);
    
    return { parentId, totalChunks };

  } catch (error) {
    console.error('Failed to queue file for processing:', error);
    throw error;
  }
}

export async function getProcessingProgress(fileId: string) {
  const stats = db.prepare(`
    SELECT 
      COUNT(*) as total,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
      SUM(CASE WHEN status = 'claimed' THEN 1 ELSE 0 END) as processing
    FROM swarm_tasks
    WHERE fileId = ?
  `).get(fileId) as any;

  return {
    fileId,
    total: stats.total || 0,
    completed: stats.completed || 0,
    failed: stats.failed || 0,
    processing: stats.processing || 0,
    percent: stats.total ? Math.round((stats.completed / stats.total) * 100) : 0
  };
}

export async function getSwarmStatus() {
  const workers = db.prepare('SELECT * FROM swarm_workers').all();
  const tasks = db.prepare(`
    SELECT status, COUNT(*) as count 
    FROM swarm_tasks 
    GROUP BY status
  `).all();

  return {
    workers,
    tasks
  };
}

let coordinatorActive = false;

export function startCoordinator() {
  if (coordinatorActive) return;
  coordinatorActive = true;
  console.log('Swarm Coordinator started.');

  const loop = async () => {
    while (coordinatorActive) {
      try {
        await processPendingTasks();
      } catch (error) {
        console.error('Coordinator loop error:', error);
      }
      await new Promise(resolve => setTimeout(resolve, 5000)); // Check every 5s
    }
  };

  loop();
}

export function stopCoordinator() {
  coordinatorActive = false;
  console.log('Swarm Coordinator stopped.');
}

async function processPendingTasks() {
  // 1. Re-queue tasks that have been 'claimed' for too long (e.g. 10 mins)
  const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  db.prepare(`
    UPDATE swarm_tasks 
    SET status = 'pending', claimedBy = NULL 
    WHERE status = 'claimed' AND updatedAt < ?
  `).run(tenMinsAgo);

  // 2. Find pending tasks
  const pendingTasks = db.prepare(`
    SELECT * FROM swarm_tasks 
    WHERE status = 'pending' 
    LIMIT 10
  `).all() as any[];

  if (pendingTasks.length === 0) return;

  console.log(`Coordinator: Found ${pendingTasks.length} pending tasks.`);

  // 3. Dispatch tasks to workers by claiming them and processing
  for (const task of pendingTasks) {
    try {
      // Claim the task
      db.prepare(`
        UPDATE swarm_tasks 
        SET status = 'claimed', claimedBy = 'coordinator', updatedAt = ?
        WHERE id = ?
      `).run(new Date().toISOString(), task.id);

      console.log(`Coordinator: Dispatching task ${task.id} (${task.type}) for file ${task.fileId}`);

      // Process the task directly (simplified worker dispatch)
      await processTask(task);

      // Mark as completed
      db.prepare(`
        UPDATE swarm_tasks 
        SET status = 'completed', updatedAt = ?
        WHERE id = ?
      `).run(new Date().toISOString(), task.id);

      console.log(`Coordinator: Task ${task.id} completed`);
    } catch (error: any) {
      console.error(`Coordinator: Task ${task.id} failed:`, error.message);
      db.prepare(`
        UPDATE swarm_tasks 
        SET status = 'failed', updatedAt = ?, errorMessage = ?
        WHERE id = ?
      `).run(new Date().toISOString(), error.message, task.id);
    }
  }
}

async function processTask(task: any) {
  // Import analyzeDocument from llm service
  const { analyzeDocument } = await import('../llm.js');
  
  const payload = JSON.parse(task.payload);
  const { text, name, mimeType } = payload;
  
  // Get file info from database
  const fileRecord = db.prepare('SELECT * FROM files WHERE id = ?').get(task.fileId) as any;
  
  if (!fileRecord || !fileRecord.originalContent) {
    throw new Error(`File ${task.fileId} not found or not processed yet`);
  }
  
  // Create a buffer from the original content
  const buffer = Buffer.from(fileRecord.originalContent);
  
  // Analyze the document chunk
  const result = await analyzeDocument(buffer, mimeType || fileRecord.mimeType, `${name}-chunk-${task.chunkIndex}`);
  
  // Store results in Neo4j
  const { getSession } = await import('../neo4j.js');
  const session = getSession();
  
  try {
    // Insert entities
    for (const entity of result.entities || []) {
      await session.run(
        `MERGE (e:Entity {name: $name, ownerId: $uid})
         SET e.type = $type, e.description = $description, e.source = $source, e.fileId = $fileId`,
        {
          name: entity.name,
          type: entity.type,
          description: entity.description || '',
          source: `swarm:${task.id}`,
          uid: 'local-user',
          fileId: task.fileId
        }
      );
    }
    
    // Insert relationships
    for (const rel of result.relationships || []) {
      await session.run(
        `MATCH (a:Entity {name: $source, ownerId: $uid})
         MATCH (b:Entity {name: $target, ownerId: $uid})
         MERGE (a)-[r:RELATED {type: $type}]->(b)
         SET r.description = $description, r.source = $source`,
        {
          source: rel.source,
          target: rel.target,
          type: rel.type,
          description: rel.description || '',
          sourceRef: `swarm:${task.id}`,
          uid: 'local-user'
        }
      );
    }
    
    // Insert events
    for (const event of result.events || []) {
      await session.run(
        `MERGE (e:Event {description: $description, ownerId: $uid})
         SET e.date = $date, e.type = 'EXTRACTED', e.source = $source, e.fileId = $fileId`,
        {
          description: event.description,
          date: event.date || '',
          source: `swarm:${task.id}`,
          uid: 'local-user',
          fileId: task.fileId
        }
      );
    }
  } finally {
    await session.close();
  }
}
