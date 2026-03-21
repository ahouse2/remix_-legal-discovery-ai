/**
 * Migration: Add timeline_suggestions table
 * Stores AI-generated timeline suggestions for quick retrieval
 */

import db from '../services/db.js';

console.log('[Migration] Creating timeline_suggestions table...');

db.exec(`
  CREATE TABLE IF NOT EXISTS timeline_suggestions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    filterType TEXT NOT NULL,
    filterValue TEXT,
    eventCount INTEGER NOT NULL,
    confidence REAL NOT NULL,
    caseId TEXT,
    ownerId TEXT NOT NULL,
    metadata TEXT,
    createdAt TEXT NOT NULL,
    updatedAt TEXT
  )
`);

// Create index for faster lookups
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_timeline_suggestions_case 
  ON timeline_suggestions(caseId, ownerId)
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_timeline_suggestions_type 
  ON timeline_suggestions(filterType)
`);

console.log('[Migration] timeline_suggestions table created successfully');
