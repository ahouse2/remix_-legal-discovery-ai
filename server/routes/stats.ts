import express from 'express';
import db from '../services/db.js';

const router = express.Router();

// GET /api/stats
router.get('/', (req: any, res) => {
  try {
    const filesCount = db.prepare('SELECT COUNT(*) as count FROM files WHERE ownerId = ?').get('local-user') as { count: number };
    const entitiesCount = db.prepare('SELECT COUNT(*) as count FROM entities WHERE ownerId = ?').get('local-user') as { count: number };
    const eventsCount = db.prepare('SELECT COUNT(*) as count FROM events WHERE ownerId = ?').get('local-user') as { count: number };

    res.json({
      filesProcessed: filesCount.count,
      entitiesExtracted: entitiesCount.count,
      eventsFound: eventsCount.count
    });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

export default router;
