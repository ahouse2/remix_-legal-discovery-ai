import express from 'express';
import db from '../services/db.js';

const router = express.Router();

// GET /api/entities
router.get('/', (req: any, res) => {
  const { caseId } = req.query;
  try {
    let stmt;
    let entities;
    if (caseId) {
      stmt = db.prepare(`
        SELECT * FROM entities 
        WHERE ownerId = ? AND caseId = ?
      `);
      entities = stmt.all('local-user', caseId);
    } else {
      stmt = db.prepare(`
        SELECT * FROM entities 
        WHERE ownerId = ?
      `);
      entities = stmt.all('local-user');
    }
    
    res.json(entities);
  } catch (error) {
    console.error('Error fetching entities:', error);
    res.status(500).json({ error: 'Failed to fetch entities' });
  }
});

export default router;
