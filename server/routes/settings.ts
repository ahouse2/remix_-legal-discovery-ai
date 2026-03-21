import express from 'express';
import { fetchOpenRouterModels } from '../services/llm.js';
import db, { swarmDB } from '../services/db.js';
import { Ollama } from 'ollama';
import { GoogleGenAI } from '@google/genai';

const router = express.Router();

const ollama = new Ollama({ host: process.env.OLLAMA_BASE_URL || 'http://localhost:11434' });

// GET /api/settings/openrouter/models
// Fetch available OpenRouter models
router.get('/openrouter/models', async (req: any, res) => {
  try {
    const userSettingsDoc = db.prepare('SELECT * FROM settings WHERE uid = ?').get('local-user') as any;
    const userSettings = userSettingsDoc || {};
    const apiKey = userSettings?.openRouterApiKey || process.env.OPENROUTER_API_KEY;
    
    console.log('[OpenRouter] Fetching models:', {
      hasDbKey: !!userSettings?.openRouterApiKey,
      hasEnvKey: !!process.env.OPENROUTER_API_KEY,
      usingKey: apiKey ? 'present' : 'missing'
    });
    
    if (!apiKey) {
      console.log('[OpenRouter] No API key available');
      return res.json([]);
    }
    
    const models = await fetchOpenRouterModels(apiKey);
    console.log(`[OpenRouter] Found ${models.length} models`);
    res.json(models);
  } catch (error: any) {
    console.error('[OpenRouter] Failed to fetch models:', error.message);
    res.status(500).json({ error: error.message || 'Failed to fetch models' });
  }
});

// GET /api/settings/ollama/models
// Fetch available Ollama models
router.get('/ollama/models', async (req: any, res) => {
  try {
    const response = await ollama.list();
    const models = response.models.map(m => ({
      id: m.name,
      name: m.name,
      size: m.size,
      family: m.details?.family
    }));
    res.json(models);
  } catch (error: any) {
    console.error('Failed to fetch Ollama models:', error.message);
    res.status(500).json({ error: error.message || 'Failed to fetch models. Is Ollama running?' });
  }
});

// GET /api/settings/gemini/models
// Fetch available Gemini models
router.get('/gemini/models', async (req: any, res) => {
  try {
    const userSettingsDoc = db.prepare('SELECT * FROM settings WHERE uid = ?').get('local-user') as any;
    const userSettings = userSettingsDoc || {};
    const apiKey = userSettings?.geminiApiKey || process.env.GEMINI_API_KEY;
    
    console.log('[Gemini] Fetching models:', {
      hasDbKey: !!userSettings?.geminiApiKey,
      hasEnvKey: !!process.env.GEMINI_API_KEY,
      usingKey: apiKey ? 'present' : 'missing'
    });
    
    if (!apiKey) {
      console.log('[Gemini] No API key available');
      return res.json([]);
    }
    
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.list();
    
    // Filter for text generation models
    const models = response.models
      .filter(m => m.description?.includes('text generation') || m.description?.includes('multimodal'))
      .map(m => ({
        id: m.name.replace('models/', ''),
        name: m.displayName || m.name,
        description: m.description
      }));
    
    console.log(`[Gemini] Found ${models.length} models`);
    res.json(models);
  } catch (error: any) {
    console.error('[Gemini] Failed to fetch models:', error.message);
    res.status(500).json({ error: error.message || 'Failed to fetch models' });
  }
});

// GET /api/settings/config
// Get complete user configuration
router.get('/config', async (req: any, res) => {
  try {
    const userSettingsDoc = db.prepare('SELECT * FROM settings WHERE uid = ?').get('local-user') as any;
    const userSettings = userSettingsDoc || {};

    res.json({
      // LLM Settings
      llmProvider: userSettings?.llmProvider || process.env.LLM_PROVIDER || 'gemini',
      ollamaModel: userSettings?.ollamaModel || process.env.OLLAMA_MODEL || 'llama3',
      ollamaBaseUrl: userSettings?.ollamaBaseUrl || process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
      openRouterModel: userSettings?.openRouterModel || process.env.OPENROUTER_MODEL || 'google/gemini-2.0-flash-001',
      geminiModel: userSettings?.geminiModel || 'gemini-2.0-flash-exp',
      
      // API Keys (return empty string for editing, not masked)
      hasOpenRouterKey: !!(userSettings?.openRouterApiKey || process.env.OPENROUTER_API_KEY),
      hasGeminiKey: !!(userSettings?.geminiApiKey || process.env.GEMINI_API_KEY),
      openRouterApiKey: userSettings?.openRouterApiKey || '',
      geminiApiKey: userSettings?.geminiApiKey || '',
      
      // Neo4j Settings
      neo4jUri: userSettings?.neo4jUri || process.env.NEO4J_URI || null,
      hasNeo4jPassword: !!userSettings?.neo4jPassword,
      neo4jUser: userSettings?.neo4jUser || process.env.NEO4J_USER || 'neo4j',
      
      // Swarm Settings
      maxConcurrentWorkers: userSettings?.maxConcurrentWorkers || 4,
      workerHeartbeatInterval: userSettings?.workerHeartbeatInterval || 10,
      
      // Convergence Settings
      convergenceSweepInterval: userSettings?.convergenceSweepInterval || 5,
      autoRunConvergence: userSettings?.autoRunConvergence !== false,
      entityResolutionThreshold: userSettings?.entityResolutionThreshold || 0.85,
      inferenceMinConfidence: userSettings?.inferenceMinConfidence || 0.6
    });
  } catch (error: any) {
    console.error('Failed to fetch config:', error);
    res.status(500).json({ error: 'Failed to fetch config' });
  }
});

// POST /api/settings/config
// Save complete user configuration
router.post('/config', async (req: any, res) => {
  const {
    llmProvider,
    ollamaModel,
    ollamaBaseUrl,
    openRouterModel,
    geminiModel,
    openRouterApiKey,
    geminiApiKey,
    neo4jUri,
    neo4jPassword,
    neo4jUser,
    maxConcurrentWorkers,
    workerHeartbeatInterval,
    convergenceSweepInterval,
    autoRunConvergence,
    entityResolutionThreshold,
    inferenceMinConfidence
  } = req.body;
  
  try {
    console.log('[Settings] Received config update:', {
      llmProvider,
      hasOpenRouterKey: !!openRouterApiKey,
      hasGeminiKey: !!geminiApiKey,
      hasNeo4jPassword: !!neo4jPassword
    });
    
    const userSettingsDoc = db.prepare('SELECT * FROM settings WHERE uid = ?').get('local-user') as any;
    const currentSettings = userSettingsDoc || {};
    
    const updateData: any = {
      llmProvider: llmProvider !== undefined ? llmProvider : currentSettings.llmProvider,
      ollamaModel: ollamaModel !== undefined ? ollamaModel : currentSettings.ollamaModel,
      ollamaBaseUrl: ollamaBaseUrl !== undefined ? ollamaBaseUrl : currentSettings.ollamaBaseUrl,
      openRouterModel: openRouterModel !== undefined ? openRouterModel : currentSettings.openRouterModel,
      geminiModel: geminiModel !== undefined ? geminiModel : currentSettings.geminiModel,
      openRouterApiKey: currentSettings.openRouterApiKey,
      geminiApiKey: currentSettings.geminiApiKey,
      neo4jUri: neo4jUri !== undefined ? neo4jUri : currentSettings.neo4jUri,
      neo4jUser: neo4jUser !== undefined ? neo4jUser : currentSettings.neo4jUser,
      maxConcurrentWorkers: maxConcurrentWorkers !== undefined ? maxConcurrentWorkers : currentSettings.maxConcurrentWorkers,
      workerHeartbeatInterval: workerHeartbeatInterval !== undefined ? workerHeartbeatInterval : currentSettings.workerHeartbeatInterval,
      convergenceSweepInterval: convergenceSweepInterval !== undefined ? convergenceSweepInterval : currentSettings.convergenceSweepInterval,
      autoRunConvergence: autoRunConvergence !== undefined ? (autoRunConvergence ? 1 : 0) : currentSettings.autoRunConvergence,
      entityResolutionThreshold: entityResolutionThreshold !== undefined ? entityResolutionThreshold : currentSettings.entityResolutionThreshold,
      inferenceMinConfidence: inferenceMinConfidence !== undefined ? inferenceMinConfidence : currentSettings.inferenceMinConfidence,
      updatedAt: new Date().toISOString()
    };

    // Update API keys only if provided (handle empty string as "clear the key")
    if (openRouterApiKey !== undefined) {
      updateData.openRouterApiKey = openRouterApiKey || null;
    }
    if (geminiApiKey !== undefined) {
      updateData.geminiApiKey = geminiApiKey || null;
    }
    if (neo4jPassword !== undefined) {
      updateData.neo4jPassword = neo4jPassword || null;
    }

    const stmt = db.prepare(`
      INSERT INTO settings (
        uid, llmProvider, ollamaModel, ollamaBaseUrl, openRouterModel, geminiModel, openRouterApiKey,
        geminiApiKey, neo4jUri, neo4jUser, neo4jPassword,
        maxConcurrentWorkers, workerHeartbeatInterval, convergenceSweepInterval,
        autoRunConvergence, entityResolutionThreshold, inferenceMinConfidence, updatedAt
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(uid) DO UPDATE SET
        llmProvider = excluded.llmProvider,
        ollamaModel = excluded.ollamaModel,
        ollamaBaseUrl = excluded.ollamaBaseUrl,
        openRouterModel = excluded.openRouterModel,
        geminiModel = excluded.geminiModel,
        openRouterApiKey = excluded.openRouterApiKey,
        geminiApiKey = excluded.geminiApiKey,
        neo4jUri = excluded.neo4jUri,
        neo4jUser = excluded.neo4jUser,
        neo4jPassword = excluded.neo4jPassword,
        maxConcurrentWorkers = excluded.maxConcurrentWorkers,
        workerHeartbeatInterval = excluded.workerHeartbeatInterval,
        convergenceSweepInterval = excluded.convergenceSweepInterval,
        autoRunConvergence = excluded.autoRunConvergence,
        entityResolutionThreshold = excluded.entityResolutionThreshold,
        inferenceMinConfidence = excluded.inferenceMinConfidence,
        updatedAt = excluded.updatedAt
    `);
    
    stmt.run(
      'local-user',
      updateData.llmProvider,
      updateData.ollamaModel,
      updateData.ollamaBaseUrl,
      updateData.openRouterModel,
      updateData.geminiModel,
      updateData.openRouterApiKey,
      updateData.geminiApiKey,
      updateData.neo4jUri,
      updateData.neo4jUser,
      updateData.neo4jPassword,
      updateData.maxConcurrentWorkers,
      updateData.workerHeartbeatInterval,
      updateData.convergenceSweepInterval,
      updateData.autoRunConvergence,
      updateData.entityResolutionThreshold,
      updateData.inferenceMinConfidence,
      updateData.updatedAt
    );
    
    // Reload SQLite schema with new settings
    if (updateData.ollamaBaseUrl) {
      process.env.OLLAMA_BASE_URL = updateData.ollamaBaseUrl;
    }
    
    res.json({ success: true });
  } catch (error: any) {
    console.error('Failed to save config:', error);
    res.status(500).json({ error: 'Failed to save config' });
  }
});

export default router;
