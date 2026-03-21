import express from 'express';
import { LegalResearchAgent } from '../services/agents/index.js';
import db from '../services/db.js';
import { VectorStore } from '../services/memory/vector-store.js';

const router = express.Router();

// Lazy initialization of research agent
let researchAgent: LegalResearchAgent | null = null;
let initialized = false;

/**
 * Initialize research agent with memory system
 */
async function initializeAgent(): Promise<LegalResearchAgent> {
  if (researchAgent && initialized) {
    return researchAgent;
  }

  console.log('[ResearchAgent] Initializing...');
  
  try {
    const vectorStore = new VectorStore(db);
    
    researchAgent = new LegalResearchAgent();
    await researchAgent.initializeWithMemory(db, vectorStore);
    initialized = true;
    
    console.log('[ResearchAgent] Initialized with memory system');
  } catch (error: any) {
    console.error('[ResearchAgent] Initialization failed:', error.message);
    // Return agent without memory
    researchAgent = new LegalResearchAgent();
    initialized = true;
  }

  return researchAgent;
}

/**
 * POST /api/research-agent/query
 * Execute comprehensive legal research across multiple sources
 */
router.post('/query', async (req: any, res) => {
  try {
    const { query, sources, jurisdiction, caseType, dateRange, limit } = req.body;

    if (!query) {
      return res.status(400).json({ error: 'Query is required' });
    }

    const agent = await initializeAgent();
    
    const result = await agent.research({
      query,
      sources,
      jurisdiction,
      caseType,
      dateRange,
      limit
    });

    res.json(result);
  } catch (error: any) {
    console.error('[ResearchAgent] Query error:', error);
    res.status(500).json({ 
      error: 'Research query failed',
      message: error.message 
    });
  }
});

/**
 * POST /api/research-agent/similar-cases
 * Find similar cases using semantic search and memory retrieval
 */
router.post('/similar-cases', async (req: any, res) => {
  try {
    const { caseDescription, limit } = req.body;

    if (!caseDescription) {
      return res.status(400).json({ error: 'Case description is required' });
    }

    const agent = await initializeAgent();
    
    const similarCases = await agent.findSimilarCases(caseDescription, limit || 5);
    
    res.json({ similarCases, count: similarCases.length });
  } catch (error: any) {
    console.error('[ResearchAgent] Similar cases error:', error);
    res.status(500).json({ 
      error: 'Failed to find similar cases',
      message: error.message 
    });
  }
});

/**
 * POST /api/research-agent/extract-citations
 * Extract legal citations from text
 */
router.post('/extract-citations', async (req: any, res) => {
  try {
    const { text } = req.body;

    if (!text) {
      return res.status(400).json({ error: 'Text is required' });
    }

    const agent = await initializeAgent();
    const citations = await agent.extractCitations(text);

    res.json({ citations, count: citations.length });
  } catch (error: any) {
    console.error('[ResearchAgent] Citation extraction error:', error);
    res.status(500).json({ 
      error: 'Failed to extract citations',
      message: error.message 
    });
  }
});

/**
 * GET /api/research-agent/status
 * Get agent status and statistics
 */
router.get('/status', async (req: any, res) => {
  try {
    const agent = await initializeAgent();
    
    // Get memory stats if available
    let memoryStats: any = null;
    // @ts-ignore - accessing private property for stats
    if (agent.memory) {
      // @ts-ignore
      memoryStats = agent.memory.getStats();
    }

    res.json({
      initialized,
      memoryEnabled: !!memoryStats,
      memoryStats,
      timestamp: new Date().toISOString()
    });
  } catch (error: any) {
    console.error('[ResearchAgent] Status error:', error);
    res.status(500).json({ 
      error: 'Failed to get status',
      message: error.message 
    });
  }
});

/**
 * GET /api/research-agent/sources
 * Get available research sources
 */
router.get('/sources', async (req: any, res) => {
  res.json({
    sources: [
      {
        id: 'courtlistener',
        name: 'CourtListener',
        description: 'Federal and state case law database',
        enabled: !!process.env.COURT_LISTENER_API_KEY
      },
      {
        id: 'judyrecords',
        name: 'JudyRecords',
        description: 'California state court records',
        enabled: true
      },
      {
        id: 'leginfo',
        name: 'LegInfo',
        description: 'California statutory law (codes and constitution)',
        enabled: true
      },
      {
        id: 'pacer',
        name: 'PACER',
        description: 'Federal court documents (requires account)',
        enabled: !!(process.env.PACER_USERNAME && process.env.PACER_PASSWORD)
      }
    ]
  });
});

export default router;
