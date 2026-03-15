import express from 'express';
import db from '../services/db.js';

const router = express.Router();

// GET /api/relationships
router.get('/', (req: any, res) => {
  const { caseId } = req.query;
  try {
    let stmt;
    let relationships;
    if (caseId) {
      stmt = db.prepare(`
        SELECT * FROM relationships 
        WHERE ownerId = ? AND caseId = ?
      `);
      relationships = stmt.all('local-user', caseId);
    } else {
      stmt = db.prepare(`
        SELECT * FROM relationships 
        WHERE ownerId = ?
      `);
      relationships = stmt.all('local-user');
    }
    
    res.json(relationships);
  } catch (error) {
    console.error('Error fetching relationships:', error);
    res.status(500).json({ error: 'Failed to fetch relationships' });
  }
});

export default router;
