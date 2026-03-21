import express from 'express';
import { boardController } from '../services/autonomy/autonomy-controller.js';
import db from '../services/db.js';

const router = express.Router();

// GET /api/autonomy/board/members
router.get('/board/members', (req, res) => {
  try {
    const members = db.prepare('SELECT * FROM board_members').all();
    res.json(members);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/autonomy/board/meeting/active
router.get('/board/meeting/active', (req, res) => {
  try {
    const meeting = db.prepare("SELECT * FROM board_meetings WHERE status = 'in_session'").get();
    res.json(meeting || null);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/autonomy/board/meeting/start
router.post('/board/meeting/start', async (req, res) => {
  const { topic } = req.body;
  try {
    const meeting = await boardController.startMeeting(topic);
    res.json(meeting);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/autonomy/board/meeting/next-turn
router.post('/board/meeting/next-turn', async (req, res) => {
  const { meetingId, context } = req.body;
  try {
    const entry = await boardController.generateDialogue(meetingId, context || '');
    res.json(entry);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/autonomy/board/meeting/end
router.post('/board/meeting/end', async (req, res) => {
  const { meetingId } = req.body;
  try {
    await boardController.endMeeting(meetingId);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
