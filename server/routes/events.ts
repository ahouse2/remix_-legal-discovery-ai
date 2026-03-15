import express from 'express';
import db from '../services/db.js';

const router = express.Router();

// GET /api/events
router.get('/', (req: any, res) => {
  const { caseId } = req.query;
  try {
    let stmt;
    let events;
    if (caseId) {
      stmt = db.prepare(`
        SELECT * FROM events 
        WHERE ownerId = ? AND caseId = ?
        ORDER BY date DESC
      `);
      events = stmt.all('local-user', caseId);
    } else {
      stmt = db.prepare(`
        SELECT * FROM events 
        WHERE ownerId = ?
        ORDER BY date DESC
      `);
      events = stmt.all('local-user');
    }
    
    res.json(events);
  } catch (error) {
    console.error('Error fetching events:', error);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

export default router;
