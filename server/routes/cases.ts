import express from 'express';
import db from '../services/db.js';

const router = express.Router();

// Get all cases for user
router.get('/', (req: any, res) => {
  try {
    const stmt = db.prepare(`
      SELECT * FROM cases 
      WHERE ownerId = ? 
      ORDER BY updatedAt DESC
    `);
    const cases = stmt.all('local-user');
    res.json(cases);
  } catch (error) {
    console.error('Error fetching cases:', error);
    res.status(500).json({ error: 'Failed to fetch cases' });
  }
});

// Create a new case
router.post('/', (req: any, res) => {
  const { name, description } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  try {
    const id = `case-${Date.now()}`;
    const now = new Date().toISOString();
    
    const stmt = db.prepare(`
      INSERT INTO cases (id, name, description, status, ownerId, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(id, name, description || '', 'active', 'local-user', now, now);
    
    res.json({
      id,
      name,
      description: description || '',
      status: 'active',
      ownerId: 'local-user',
      createdAt: now,
      updatedAt: now
    });
  } catch (error) {
    console.error('Error creating case:', error);
    res.status(500).json({ error: 'Failed to create case' });
  }
});

export default router;
