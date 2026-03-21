/**
 * Migration: Add annotations table
 * Stores user annotations for documents (highlights, crops, notes, drawings)
 */

import db from '../services/db.js';

console.log('[Migration] Creating annotations table...');

db.exec(`
  CREATE TABLE IF NOT EXISTS annotations (
    id TEXT PRIMARY KEY,
    documentId TEXT NOT NULL,
    caseId TEXT,
    type TEXT NOT NULL CHECK(type IN ('highlight', 'crop', 'note', 'drawing')),
    data TEXT NOT NULL,
    color TEXT,
    note TEXT,
    createdAt TEXT NOT NULL,
    createdBy TEXT NOT NULL,
    updatedAt TEXT
  )
`);

// Create indexes for faster lookups
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_annotations_document 
  ON annotations(documentId, caseId)
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_annotations_type 
  ON annotations(type)
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_annotations_created 
  ON annotations(createdAt DESC)
`);

console.log('[Migration] annotations table created successfully');
