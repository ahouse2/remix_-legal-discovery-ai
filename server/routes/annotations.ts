import express from 'express';
import db from '../services/db.js';

const router = express.Router();

interface Annotation {
  id: string;
  type: 'highlight' | 'crop' | 'note' | 'drawing';
  data: any;
  color?: string;
  note?: string;
  createdAt: string;
  createdBy: string;
}

// GET /api/annotations
// Get all annotations for a document
router.get('/', async (req: any, res) => {
  const { documentId, caseId } = req.query;
  
  if (!documentId) {
    return res.status(400).json({ error: 'documentId is required' });
  }

  try {
    const stmt = db.prepare(`
      SELECT * FROM annotations
      WHERE documentId = ? ${caseId ? 'AND caseId = ?' : ''}
      ORDER BY createdAt ASC
    `);
    
    const annotations = caseId 
      ? stmt.all(documentId, caseId)
      : stmt.all(documentId);

    res.json({
      success: true,
      annotations: annotations.map(a => ({
        ...a,
        data: typeof a.data === 'string' ? JSON.parse(a.data) : a.data
      }))
    });
  } catch (error: any) {
    console.error('[Annotations API] Error fetching annotations:', error.message);
    res.status(500).json({ error: error.message || 'Failed to fetch annotations' });
  }
});

// POST /api/annotations
// Save annotations for a document
router.post('/', async (req: any, res) => {
  const { documentId, caseId, annotations } = req.body;
  
  if (!documentId || !annotations) {
    return res.status(400).json({ error: 'documentId and annotations are required' });
  }

  try {
    // Use transaction for atomic updates
    const transaction = db.transaction(() => {
      // Delete existing annotations for this document
      db.prepare('DELETE FROM annotations WHERE documentId = ?').run(documentId);
      
      // Insert new annotations
      const insertStmt = db.prepare(`
        INSERT INTO annotations (
          id, documentId, caseId, type, data, color, note, 
          createdAt, createdBy, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      
      for (const annotation of annotations) {
        insertStmt.run(
          annotation.id,
          documentId,
          caseId || null,
          annotation.type,
          typeof annotation.data === 'object' ? JSON.stringify(annotation.data) : annotation.data,
          annotation.color || null,
          annotation.note || null,
          annotation.createdAt || new Date().toISOString(),
          annotation.createdBy || 'user',
          new Date().toISOString()
        );
      }
    });

    transaction();

    console.log(`[Annotations API] Saved ${annotations.length} annotations for document ${documentId}`);

    res.json({
      success: true,
      message: `Saved ${annotations.length} annotations`,
      count: annotations.length
    });
  } catch (error: any) {
    console.error('[Annotations API] Error saving annotations:', error.message);
    res.status(500).json({ error: error.message || 'Failed to save annotations' });
  }
});

// DELETE /api/annotations/:id
// Delete a specific annotation
router.delete('/:id', async (req: any, res) => {
  const { id } = req.params;

  try {
    db.prepare('DELETE FROM annotations WHERE id = ?').run(id);
    
    console.log(`[Annotations API] Deleted annotation ${id}`);

    res.json({
      success: true,
      message: 'Annotation deleted'
    });
  } catch (error: any) {
    console.error('[Annotations API] Error deleting annotation:', error.message);
    res.status(500).json({ error: error.message || 'Failed to delete annotation' });
  }
});

// PUT /api/annotations/:id
// Update a specific annotation
router.put('/:id', async (req: any, res) => {
  const { id } = req.params;
  const { data, color, note } = req.body;

  try {
    db.prepare(`
      UPDATE annotations
      SET data = ?, color = ?, note = ?, updatedAt = ?
      WHERE id = ?
    `).run(
      typeof data === 'object' ? JSON.stringify(data) : data,
      color || null,
      note || null,
      new Date().toISOString(),
      id
    );

    console.log(`[Annotations API] Updated annotation ${id}`);

    res.json({
      success: true,
      message: 'Annotation updated'
    });
  } catch (error: any) {
    console.error('[Annotations API] Error updating annotation:', error.message);
    res.status(500).json({ error: error.message || 'Failed to update annotation' });
  }
});

export default router;
