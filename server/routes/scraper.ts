import express from 'express';
import scraperCoordinator, { 
  queueScraperTask, 
  getScraperStatus,
  triggerScraperForLegalTheory 
} from '../services/scraper/scraper-coordinator.js';

const router = express.Router();

// POST /api/scraper/search
// Queue a new scraper task
router.post('/search', async (req: any, res) => {
  const { type, source, query, priority = 'medium', metadata = {} } = req.body;
  
  if (!type || !source || !query) {
    return res.status(400).json({ error: 'type, source, and query are required' });
  }
  
  try {
    const taskId = await queueScraperTask({
      type,
      source,
      query,
      priority,
      metadata
    });
    
    res.json({ success: true, taskId });
  } catch (error: any) {
    console.error('[Scraper API] Error queuing task:', error);
    res.status(500).json({ error: error.message || 'Failed to queue task' });
  }
});

// POST /api/scraper/legal-theory
// Trigger comprehensive scraping for a legal theory
router.post('/legal-theory', async (req: any, res) => {
  const { legalTheory, ownerId = 'local-user' } = req.body;
  
  if (!legalTheory) {
    return res.status(400).json({ error: 'legalTheory is required' });
  }
  
  try {
    const result = await triggerScraperForLegalTheory(legalTheory, ownerId);
    res.json({ 
      success: true, 
      message: `Queued ${result.tasksQueued} scraper tasks for "${legalTheory}"`,
      tasksQueued: result.tasksQueued
    });
  } catch (error: any) {
    console.error('[Scraper API] Error triggering legal theory scrape:', error);
    res.status(500).json({ error: error.message || 'Failed to trigger scraping' });
  }
});

// GET /api/scraper/status
// Get current scraper queue status and stats
router.get('/status', async (req: any, res) => {
  try {
    const status = await getScraperStatus();
    res.json(status);
  } catch (error: any) {
    console.error('[Scraper API] Error getting status:', error);
    res.status(500).json({ error: error.message || 'Failed to get status' });
  }
});

// POST /api/scraper/clear-queue
// Clear all pending tasks from queue
router.post('/clear-queue', async (req: any, res) => {
  try {
    await scraperCoordinator.clearScraperQueue();
    res.json({ success: true, message: 'Queue cleared' });
  } catch (error: any) {
    console.error('[Scraper API] Error clearing queue:', error);
    res.status(500).json({ error: error.message || 'Failed to clear queue' });
  }
});

// POST /api/scraper/citation-gap
// Fill citation gaps in the graph
router.post('/citation-gap', async (req: any, res) => {
  const { citations, ownerId = 'local-user' } = req.body;
  
  if (!citations || !Array.isArray(citations)) {
    return res.status(400).json({ error: 'citations array is required' });
  }
  
  try {
    const taskId = await queueScraperTask({
      type: 'citation-gap',
      priority: 'high',
      source: 'courtlistener',
      query: `Missing ${citations.length} citations`,
      metadata: { citations, ownerId }
    });
    
    res.json({ success: true, taskId });
  } catch (error: any) {
    console.error('[Scraper API] Error filling citation gaps:', error);
    res.status(500).json({ error: error.message || 'Failed to fill citation gaps' });
  }
});

export default router;
