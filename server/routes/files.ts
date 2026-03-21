import express from 'express';
import { analyzeDocument } from '../services/llm.js';
import { getSession } from '../services/neo4j.js';
import { getDriveClientForUser } from '../services/drive.js';
import db, { swarmDB } from '../services/db.js';
import crypto from 'crypto';
import { queueFileForProcessing, getProcessingProgress } from '../services/swarm/coordinator.js';
import { queueFilesForProcessing, getBatchProgress, startParallelWorkers } from '../services/swarm/parallel-workers.js';

const router = express.Router();

// GET /api/files
// Returns a list of files for the user and case
router.get('/', (req: any, res) => {
  const { caseId } = req.query;
  try {
    let stmt;
    let files;
    if (caseId) {
      stmt = db.prepare(`
        SELECT * FROM files 
        WHERE ownerId = ? AND caseId = ?
        ORDER BY createdAt DESC
      `);
      files = stmt.all('local-user', caseId);
    } else {
      stmt = db.prepare(`
        SELECT * FROM files 
        WHERE ownerId = ?
        ORDER BY createdAt DESC
      `);
      files = stmt.all('local-user');
    }
    
    // Parse JSON fields
    const parsedFiles = files.map((f: any) => ({
      ...f,
      topics: f.topics ? JSON.parse(f.topics) : [],
      embedding: f.embedding ? JSON.parse(f.embedding) : null,
      processed: f.processed === 1
    }));
    
    res.json(parsedFiles);
  } catch (error) {
    console.error('Error fetching files:', error);
    res.status(500).json({ error: 'Failed to fetch files' });
  }
});

// GET /api/files/:id
// Returns details for a specific file
router.get('/:id', (req: any, res) => {
  const { id } = req.params;
  try {
    const stmt = db.prepare(`
      SELECT * FROM files 
      WHERE id = ? AND ownerId = ?
    `);
    const file = stmt.get(id, 'local-user') as any;
    
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    // Parse JSON fields
    const parsedFile = {
      ...file,
      topics: file.topics ? JSON.parse(file.topics) : [],
      embedding: file.embedding ? JSON.parse(file.embedding) : null,
      processed: file.processed === 1
    };
    
    res.json(parsedFile);
  } catch (error) {
    console.error('Error fetching file:', error);
    res.status(500).json({ error: 'Failed to fetch file' });
  }
});

// POST /api/files/batch
// Inserts multiple files into SQLite
router.post('/batch', (req: any, res) => {
  const { files } = req.body;
  if (!files || !Array.isArray(files)) {
    return res.status(400).json({ error: 'Files array is required' });
  }

  try {
    const stmt = db.prepare(`
      INSERT INTO files (id, name, mimeType, webViewLink, thumbnailLink, driveId, processed, ownerId, caseId, createdAt, size)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO NOTHING
    `);
    
    const insertMany = db.transaction((filesToInsert: any[]) => {
      for (const file of filesToInsert) {
        stmt.run(
          file.id || `file-${Date.now()}-${Math.random()}`,
          file.name,
          file.mimeType,
          file.webViewLink || '',
          file.thumbnailLink || '',
          file.driveId || file.id,
          file.processed ? 1 : 0,
          'local-user',
          file.caseId,
          new Date().toISOString(),
          file.size || '0'
        );
      }
    });
    
    insertMany(files);
    res.json({ success: true, count: files.length });
  } catch (error) {
    console.error('Error inserting batch files:', error);
    res.status(500).json({ error: 'Failed to insert files' });
  }
});

// GET /api/files/folders
// Returns a list of folders from Drive
router.get('/folders', async (req: any, res) => {
  try {
    const drive = await getDriveClientForUser('local-user');
    
    const response = await drive.files.list({
      q: "mimeType='application/vnd.google-apps.folder' and trashed=false",
      fields: 'files(id, name)',
      pageSize: 100,
      orderBy: 'name'
    });
    
    res.json({ folders: response.data.files || [] });
  } catch (error: any) {
    console.error('Error listing folders:', error);
    res.status(500).json({ error: error.message || 'Failed to list folders' });
  }
});

// POST /api/files/index
// Returns a list of files from Drive, recursively
router.post('/index', async (req: any, res) => {
  const { googleTokens, folderId } = req.body;
  try {
    const drive = await getDriveClientForUser('local-user', undefined, googleTokens);
    
    let allFiles: any[] = [];
    
    if (folderId) {
      // Recursive folder search
      const getFilesInFolder = async (currentFolderId: string) => {
        let pageToken: string | undefined = undefined;
        do {
          const response = await drive.files.list({
            q: `'${currentFolderId}' in parents and trashed=false`,
            fields: 'nextPageToken, files(id, name, mimeType, webViewLink, thumbnailLink, size)',
            pageSize: 100,
            pageToken: pageToken
          });
          
          const files = response.data.files || [];
          for (const file of files) {
            if (file.mimeType === 'application/vnd.google-apps.folder') {
              await getFilesInFolder(file.id!);
            } else if (
              file.mimeType === 'application/pdf' ||
              file.mimeType === 'text/plain' ||
              file.mimeType?.includes('image/') ||
              file.mimeType === 'application/vnd.google-apps.document' ||
              file.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            ) {
              allFiles.push(file);
            }
          }
          pageToken = response.data.nextPageToken || undefined;
        } while (pageToken);
      };
      
      await getFilesInFolder(folderId);
    } else {
      // Search entire drive
      const query = "(mimeType='application/pdf' or mimeType='text/plain' or mimeType contains 'image/' or mimeType='application/vnd.google-apps.document' or mimeType='application/vnd.openxmlformats-officedocument.wordprocessingml.document') and trashed=false";
      let pageToken: string | undefined = undefined;
      do {
        const response = await drive.files.list({
          q: query,
          fields: 'nextPageToken, files(id, name, mimeType, webViewLink, thumbnailLink, size)',
          pageSize: 100,
          pageToken: pageToken
        });
        
        allFiles = allFiles.concat(response.data.files || []);
        pageToken = response.data.nextPageToken || undefined;
      } while (pageToken);
    }
    
    res.json({ files: allFiles });
  } catch (error: any) {
    console.error('Error indexing files:', error);
    res.status(500).json({ error: error.message || 'Failed to index files' });
  }
});

// POST /api/files/process
// Accepts file metadata, downloads from Drive, analyzes with Gemini, and returns analysis
router.post('/process', async (req: any, res) => {
  const { fileId, driveId, name, mimeType, googleTokens, caseId } = req.body;
  
  if (!name || !mimeType || !driveId) {
    return res.status(400).json({ error: 'Missing file name, mimeType, or driveId' });
  }
  
  try {
    const drive = await getDriveClientForUser('local-user', undefined, googleTokens);
    
    // Download file from Drive
    let fileDataBuffer: ArrayBuffer;
    let exportMimeType = mimeType;
    
    // Google Workspace documents (Docs) cannot be downloaded directly via alt=media.
    // They must be exported.
    if (mimeType.includes('application/vnd.google-apps')) {
      if (mimeType === 'application/vnd.google-apps.document') {
        exportMimeType = 'text/plain';
        const response = await drive.files.export({ fileId: driveId, mimeType: exportMimeType }, { responseType: 'arraybuffer' });
        fileDataBuffer = response.data as ArrayBuffer;
      } else {
        return res.status(400).json({ error: 'Unsupported Google Workspace document type.' });
      }
    } else {
          const response = await drive.files.get({ fileId: driveId, alt: 'media' }, { responseType: 'arraybuffer' });
      fileDataBuffer = response.data as ArrayBuffer;
    }
    
    const buffer = Buffer.from(fileDataBuffer);
    
    // Calculate hash for deduplication
    const hashSum = crypto.createHash('sha256');
    hashSum.update(buffer);
    const fileHash = hashSum.digest('hex');

    // Check if file already exists in this case by hash
    const existingFileStmt = db.prepare('SELECT id, processed FROM files WHERE fileHash = ? AND caseId = ? AND ownerId = ?');
    const existingFile = existingFileStmt.get(fileHash, caseId, 'local-user') as any;

    if (existingFile && existingFile.processed) {
      console.log(`File already processed (deduplicated): ${name}`);
      return res.json({
        message: 'File already processed',
        duplicate: true,
        fileId: existingFile.id
      });
    }

    // Fetch user LLM settings
    const userSettingsDoc = db.prepare('SELECT * FROM settings WHERE uid = ?').get('local-user') as any;
    const userSettings = userSettingsDoc || {};
    
    res.json({
      message: 'Processing initialized',
      fileId: fileId,
      status: 'background_active',
      tracking: `/api/files/${fileId}/progress`
    });

    // Run analysis asynchronously
    (async () => {
      try {
        console.log(`[Background] Starting high-fidelity analysis for ${name}...`);
        const { summary, entities, relationships, events, topics, embedding } = await analyzeDocument(
          buffer,
          exportMimeType,
          name,
          userSettings
        );

        // 1. Save to SQLite
        try {
          const stmtFile = db.prepare(`
            INSERT INTO files (id, name, mimeType, summary, topics, embedding, ownerId, caseId, processed, createdAt, fileHash, originalContent)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              name = excluded.name,
              summary = excluded.summary,
              topics = excluded.topics,
              embedding = excluded.embedding,
              processed = excluded.processed,
              fileHash = excluded.fileHash,
              originalContent = excluded.originalContent
          `);
          stmtFile.run(
            fileId,
            name,
            mimeType,
            summary,
            JSON.stringify(topics),
            JSON.stringify(embedding),
            'local-user',
            caseId,
            1,
            new Date().toISOString(),
            fileHash,
            buffer
          );
          console.log('[Background] File saved to SQLite:', fileId);

          // Save entities
          const stmtEntity = db.prepare(`
            INSERT INTO entities (name, type, description, properties, fileId, ownerId, caseId)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `);
          for (const e of entities) {
            stmtEntity.run(e.name, e.type, e.description || null, e.properties ? JSON.stringify(e.properties) : null, fileId, 'local-user', caseId);
          }

          // Save relationships
          if (relationships && relationships.length > 0) {
            const stmtRel = db.prepare(`
              INSERT INTO relationships (sourceEntity, targetEntity, type, description, fileId, ownerId, caseId)
              VALUES (?, ?, ?, ?, ?, ?, ?)
            `);
            for (const r of relationships) {
              stmtRel.run(r.source, r.target, r.type, r.description || null, fileId, 'local-user', caseId);
            }
          }

          // Save events
          const stmtEvent = db.prepare(`
            INSERT INTO events (date, description, involvedEntities, fileId, ownerId, caseId)
            VALUES (?, ?, ?, ?, ?, ?)
          `);
          for (const e of events) {
            stmtEvent.run(e.date, e.description, e.involvedEntities ? JSON.stringify(e.involvedEntities) : null, fileId, 'local-user', caseId);
          }

          console.log('[Background] Entities, relationships, and events saved to SQLite');

        } catch (err) {
          console.error('[Background] SQLite save error:', err);
        }

        // 2. Save to Neo4j
        const session = getSession();
        try {
          // Create the EvidenceFile node
          await session.run(
            `MERGE (f:EvidenceFile {id: $fileId})
             SET f.name = $name, f.summary = $summary, f.mimeType = $mimeType, f.ownerId = $uid`,
            { fileId, name, summary, mimeType, uid: 'local-user' }
          );

          // Create Entity nodes and link them
          for (const entity of entities) {
            await session.run(
              `MERGE (ent:Entity {name: $name, ownerId: $uid})
               SET ent.type = $type, ent.description = $description, ent.properties = $properties
               MERGE (f:EvidenceFile {id: $fileId})
               MERGE (f)-[:MENTIONS]->(ent)`,
              { 
                name: entity.name, 
                type: entity.type || 'UNKNOWN', 
                description: entity.description || '',
                properties: entity.properties ? JSON.stringify(entity.properties) : '',
                fileId, 
                uid: 'local-user' 
              }
            );
          }

          // Create explicit relationships between entities
          if (relationships && relationships.length > 0) {
            for (const rel of relationships) {
              // Sanitize relationship type (must be uppercase, no spaces)
              const relType = (rel.type || 'RELATED_TO').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
              await session.run(
                `MERGE (source:Entity {name: $sourceName, ownerId: $uid})
                 MERGE (target:Entity {name: $targetName, ownerId: $uid})
                 MERGE (source)-[r:${relType}]->(target)
                 SET r.description = $description, r.fileId = $fileId`,
                {
                  sourceName: rel.source,
                  targetName: rel.target,
                  description: rel.description || '',
                  fileId,
                  uid: 'local-user'
                }
              );
            }
          }

          // Create FactPattern/Event nodes and link them to the file and involved entities
          for (const event of events) {
            await session.run(
              `MERGE (e:Event {description: $description, ownerId: $uid})
               SET e.date = $date
               MERGE (f:EvidenceFile {id: $fileId})
               MERGE (f)-[:REVEALS_FACT]->(e)`,
              { description: event.description, date: event.date || 'Unknown', fileId, uid: 'local-user' }
            );

            if (event.involvedEntities && event.involvedEntities.length > 0) {
              for (const entityName of event.involvedEntities) {
                await session.run(
                  `MERGE (e:Event {description: $description, ownerId: $uid})
                   MERGE (ent:Entity {name: $entityName, ownerId: $uid})
                   MERGE (e)-[:INVOLVES]->(ent)`,
                  { description: event.description, entityName, uid: 'local-user' }
                );
              }
            }
          }

          // Create LegalTheory nodes and link them to the file
          for (const topic of topics) {
            await session.run(
              `MERGE (t:LegalTheory {name: $topic, ownerId: $uid})
               MERGE (f:EvidenceFile {id: $fileId})
               MERGE (f)-[:SUPPORTS_THEORY]->(t)`,
              { topic, fileId, uid: 'local-user' }
            );
          }

        } catch (err) {
          console.error('[Background] Neo4j ingestion error:', err);
        } finally {
          await session.close();
        }
      } catch (error: any) {
        console.error(`[Background] Async processing failed for ${name}:`, error);
      }
    })();
  } catch (error: any) {
    console.error('Error starting file process:', error);
    res.status(500).json({ error: error.message || 'Failed to initialize processing' });
  }
});

// POST /api/files/process-swarm
// Queues file for swarm-based parallel processing with chunking support
router.post('/process-swarm', async (req: any, res) => {
  const { fileId, driveId, name, mimeType, googleTokens, caseId, priority = 'medium' } = req.body;
  
  if (!name || !mimeType || !driveId) {
    return res.status(400).json({ error: 'Missing file name, mimeType, or driveId' });
  }
  
  try {
    const drive = await getDriveClientForUser('local-user', undefined, googleTokens);
    
    // Download file from Drive
    let fileDataBuffer: ArrayBuffer;
    let exportMimeType = mimeType;
    
    if (mimeType.includes('application/vnd.google-apps')) {
      if (mimeType === 'application/vnd.google-apps.document') {
        exportMimeType = 'text/plain';
        const response = await drive.files.export({ fileId: driveId, mimeType: exportMimeType }, { responseType: 'arraybuffer' });
        fileDataBuffer = response.data as ArrayBuffer;
      } else {
        return res.status(400).json({ error: 'Unsupported Google Workspace document type.' });
      }
    } else {
      const response = await drive.files.get({ fileId: driveId, alt: 'media' }, { responseType: 'arraybuffer' });
      fileDataBuffer = response.data as ArrayBuffer;
    }
    
    const buffer = Buffer.from(fileDataBuffer);
    
    // Calculate hash for deduplication
    const hashSum = crypto.createHash('sha256');
    hashSum.update(buffer);
    const fileHash = hashSum.digest('hex');

    // Check if file already exists in this case by hash
    const existingFileStmt = db.prepare('SELECT id, processed FROM files WHERE fileHash = ? AND caseId = ? AND ownerId = ?');
    const existingFile = existingFileStmt.get(fileHash, caseId, 'local-user') as any;

    if (existingFile && existingFile.processed) {
      console.log(`File already processed (deduplicated): ${name}`);
      return res.json({
        message: 'File already processed',
        duplicate: true,
        fileId: existingFile.id,
        queued: false
      });
    }

    // Save file to SQLite first (without analysis)
    const fileIdToUse = fileId || `file-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    db.prepare(`
      INSERT INTO files (id, name, mimeType, ownerId, caseId, createdAt, fileHash, originalContent, processed)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        mimeType = excluded.mimeType,
        fileHash = excluded.fileHash,
        originalContent = excluded.originalContent,
        processed = 0
    `).run(
      fileIdToUse,
      name,
      mimeType,
      'local-user',
      caseId || null,
      new Date().toISOString(),
      fileHash,
      buffer
    );

    // Queue for swarm processing
    const taskId = await queueFileForProcessing(fileIdToUse, { 
      caseId, 
      priority: priority as any 
    });

    console.log(`[Swarm] File ${name} queued for processing with task ${taskId}`);

    res.json({
      message: 'File queued for swarm processing',
      fileId: fileIdToUse,
      taskId,
      queued: true,
      estimatedProcessingTime: '30-120 seconds'
    });

  } catch (error: any) {
    console.error('Error queuing file for swarm processing:', error);
    res.status(500).json({ error: error.message || 'Failed to queue file' });
  }
});

// GET /api/files/:id/progress
// Returns real-time processing progress for a file
router.get('/:id/progress', (req: any, res) => {
  const { id } = req.params;
  
  try {
    const progress = getProcessingProgress(id);
    
    const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id) as any;
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    res.json({
      fileId: id,
      fileName: file.name,
      ...progress,
      percentComplete: progress.totalTasks > 0 
        ? Math.round((progress.completedTasks / progress.totalTasks) * 100) 
        : 0
    });
  } catch (error: any) {
    console.error('Error fetching progress:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch progress' });
  }
});

// GET /api/swarm/status
// Returns current swarm coordination status
router.get('/swarm/status', (req: any, res) => {
  try {
    const { getSwarmStatus } = require('../services/swarm/coordinator.js');
    
    Promise.resolve(getSwarmStatus()).then(status => {
      res.json(status);
    }).catch((error: any) => {
      console.error('Error fetching swarm status:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch swarm status' });
    });
  } catch (error: any) {
    console.error('Error fetching swarm status:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch swarm status' });
  }
});

// POST /api/files/batch-process
// Queue multiple files for parallel processing using worker pool
router.post('/batch-process', async (req: any, res) => {
  const { fileIds, caseId } = req.body;
  
  if (!fileIds || !Array.isArray(fileIds)) {
    return res.status(400).json({ error: 'fileIds array is required' });
  }
  
  try {
    // Get file details from database
    const files = fileIds.map(id => {
      const file = db.prepare('SELECT id, driveId, name, mimeType FROM files WHERE id = ?').get(id) as any;
      if (!file) throw new Error(`File not found: ${id}`);
      return {
        ...file,
        caseId: caseId || file.caseId
      };
    });
    
    // Queue all files for parallel processing
    const result = await queueFilesForProcessing(files, 'local-user');
    
    console.log(`📦 Queued ${result.queued} files for parallel processing`);
    
    res.json({
      success: true,
      message: `Queued ${result.queued} files for parallel processing`,
      batchId: result.parentId,
      queued: result.queued
    });
  } catch (error: any) {
    console.error('Error queuing batch process:', error);
    res.status(500).json({ error: error.message || 'Failed to queue batch process' });
  }
});

// GET /api/files/batch-progress/:batchId
// Get processing progress for a batch of files
router.get('/batch-progress/:batchId', (req: any, res) => {
  const { batchId } = req.params;
  
  try {
    const progress = getBatchProgress(batchId);
    
    res.json({
      batchId,
      ...progress,
      status: progress.percentComplete === 100 ? 'complete' : 
              progress.processing > 0 ? 'processing' : 
              progress.pending > 0 ? 'queued' : 'unknown'
    });
  } catch (error: any) {
    console.error('Error fetching batch progress:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch batch progress' });
  }
});

// GET /api/workers/status
// Get parallel worker pool status
router.get('/workers/status', (req: any, res) => {
  try {
    const { getWorkerPoolStatus } = require('../services/swarm/parallel-workers.js');
    const status = getWorkerPoolStatus();
    
    res.json({
      active: status.active,
      totalWorkers: status.totalWorkers,
      busyWorkers: status.busyWorkers,
      idleWorkers: status.idleWorkers,
      totalTasksCompleted: status.totalTasksCompleted,
      workers: status.workers,
      concurrency: process.env.MAX_CONCURRENT_WORKERS || 5
    });
  } catch (error: any) {
    console.error('Error fetching worker status:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch worker status' });
  }
});

// POST /api/workers/scale
// Scale worker pool up or down
router.post('/workers/scale', (req: any, res) => {
  const { count } = req.body;
  
  if (!count || count < 1 || count > 20) {
    return res.status(400).json({ error: 'Worker count must be between 1 and 20' });
  }
  
  try {
    const { stopParallelWorkers } = require('../services/swarm/parallel-workers.js');
    
    // Stop existing workers
    stopParallelWorkers();
    
    // Update environment variable
    process.env.MAX_CONCURRENT_WORKERS = count.toString();
    
    // Restart workers with new count
    setTimeout(() => {
      startParallelWorkers();
    }, 500);
    
    res.json({
      success: true,
      message: `Scaling worker pool to ${count} workers`,
      newCount: count
    });
  } catch (error: any) {
    console.error('Error scaling workers:', error);
    res.status(500).json({ error: error.message || 'Failed to scale workers' });
  }
});

export default router;
