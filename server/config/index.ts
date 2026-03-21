/**
 * Centralized Configuration Module
 * 
 * Validates and provides access to all required environment variables.
 * This module should be imported early in the application lifecycle.
 */

export interface AppConfig {
  // Server
  port: number;
  nodeEnv: 'development' | 'production' | 'test';
  appUrl: string;
  
  // Database
  neo4jUri: string;
  neo4jUser: string;
  neo4jPassword: string;
  
  // LLM Providers
  llmProvider: 'gemini' | 'openrouter' | 'ollama';
  geminiApiKey: string;
  openRouterApiKey: string;
  openRouterModel: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  
  // Google OAuth (for Drive integration)
  googleClientId: string;
  googleClientSecret: string;
  
  // Swarm Configuration
  maxConcurrentWorkers: number;
  workerHeartbeatInterval: number;
  
  // Convergence Configuration
  convergenceSweepInterval: number;
  entityResolutionThreshold: number;
  inferenceMinConfidence: number;
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

// Default configuration values
const defaults: Partial<AppConfig> = {
  port: 3000,
  nodeEnv: 'development',
  appUrl: 'http://localhost:3000',
  neo4jUri: 'bolt://localhost:7687',
  neo4jUser: 'neo4j',
  llmProvider: 'gemini',
  openRouterModel: 'google/gemini-2.0-flash-001',
  ollamaBaseUrl: 'http://localhost:11434',
  ollamaModel: 'llama3',
  maxConcurrentWorkers: 4,
  workerHeartbeatInterval: 10,
  convergenceSweepInterval: 5,
  entityResolutionThreshold: 0.85,
  inferenceMinConfidence: 0.6
};

let _config: AppConfig | null = null;
let _validated = false;

/**
 * Validate all required environment variables
 */
export function validateConfig(): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  
  // Check Neo4j credentials (required for graph operations)
  if (!process.env.NEO4J_URI && !defaults.neo4jUri) {
    errors.push('NEO4J_URI environment variable is required');
  }
  
  if (!process.env.NEO4J_PASSWORD) {
    errors.push('NEO4J_PASSWORD environment variable is required');
  }
  
  // Check LLM provider configuration
  const provider = process.env.LLM_PROVIDER || defaults.llmProvider;
  
  if (provider === 'gemini' && !process.env.GEMINI_API_KEY) {
    warnings.push('GEMINI_API_KEY not set - Gemini provider will not work');
  }
  
  if (provider === 'openrouter' && !process.env.OPENROUTER_API_KEY) {
    warnings.push('OPENROUTER_API_KEY not set - OpenRouter provider will not work');
  }
  
  // Check Google OAuth (optional, only needed for Drive integration)
  if (!process.env.GOOGLE_CLIENT_ID) {
    warnings.push('GOOGLE_CLIENT_ID not set - Google Drive integration will not work');
  }
  
  if (!process.env.GOOGLE_CLIENT_SECRET) {
    warnings.push('GOOGLE_CLIENT_SECRET not set - Google Drive integration will not work');
  }
  
  // Validate numeric values
  const maxWorkers = parseInt(process.env.MAX_CONCURRENT_WORKERS || '4', 10);
  if (isNaN(maxWorkers) || maxWorkers < 1) {
    errors.push('MAX_CONCURRENT_WORKERS must be a positive integer');
  }
  
  const resolutionThreshold = parseFloat(process.env.ENTITY_RESOLUTION_THRESHOLD || '0.85');
  if (isNaN(resolutionThreshold) || resolutionThreshold < 0 || resolutionThreshold > 1) {
    errors.push('ENTITY_RESOLUTION_THRESHOLD must be between 0 and 1');
  }
  
  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}

/**
 * Get the complete application configuration
 * Validates environment variables on first call
 */
export function getConfig(): AppConfig {
  if (!_validated) {
    const validation = validateConfig();
    if (!validation.valid) {
      throw new Error(`Configuration validation failed:\n${validation.errors.join('\n')}`);
    }
    _validated = true;
  }
  
  if (!_config) {
    _config = {
      // Server
      port: parseInt(process.env.PORT?.toString() || defaults.port!.toString(), 10),
      nodeEnv: (process.env.NODE_ENV as any) || defaults.nodeEnv!,
      appUrl: process.env.APP_URL || defaults.appUrl!,
      
      // Database
      neo4jUri: process.env.NEO4J_URI || defaults.neo4jUri!,
      neo4jUser: process.env.NEO4J_USER || defaults.neo4jUser!,
      neo4jPassword: process.env.NEO4J_PASSWORD || '',
      
      // LLM Providers
      llmProvider: (process.env.LLM_PROVIDER as any) || defaults.llmProvider!,
      geminiApiKey: process.env.GEMINI_API_KEY || '',
      openRouterApiKey: process.env.OPENROUTER_API_KEY || '',
      openRouterModel: process.env.OPENROUTER_MODEL || defaults.openRouterModel!,
      ollamaBaseUrl: process.env.OLLAMA_BASE_URL || defaults.ollamaBaseUrl!,
      ollamaModel: process.env.OLLAMA_MODEL || defaults.ollamaModel!,
      
      // Google OAuth
      googleClientId: process.env.GOOGLE_CLIENT_ID || '',
      googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      
      // Swarm Configuration
      maxConcurrentWorkers: parseInt(process.env.MAX_CONCURRENT_WORKERS || defaults.maxConcurrentWorkers!.toString(), 10),
      workerHeartbeatInterval: parseInt(process.env.WORKER_HEARTBEAT_INTERVAL || defaults.workerHeartbeatInterval!.toString(), 10),
      
      // Convergence Configuration
      convergenceSweepInterval: parseInt(process.env.CONVERGENCE_SWEEP_INTERVAL || defaults.convergenceSweepInterval!.toString(), 10),
      entityResolutionThreshold: parseFloat(process.env.ENTITY_RESOLUTION_THRESHOLD || defaults.entityResolutionThreshold!.toString()),
      inferenceMinConfidence: parseFloat(process.env.INFERENCE_MIN_CONFIDENCE || defaults.inferenceMinConfidence!.toString())
    };
  }
  
  return _config;
}

/**
 * Get a specific configuration value by key
 */
export function get<K extends keyof AppConfig>(key: K): AppConfig[K] {
  const config = getConfig();
  return config[key];
}

/**
 * Check if a required configuration value is present
 */
export function has<K extends keyof AppConfig>(key: K): boolean {
  try {
    const value = get(key);
    return value !== undefined && value !== '';
  } catch {
    return false;
  }
}

/**
 * Check if the system is ready to operate
 * Returns true if all critical dependencies are configured
 */
export function isReady(): boolean {
  const validation = validateConfig();
  return validation.valid;
}

/**
 * Get configuration summary for health checks
 */
export function getHealthSummary(): Record<string, boolean> {
  return {
    neo4jConfigured: !!(process.env.NEO4J_URI && process.env.NEO4J_PASSWORD),
    geminiConfigured: !!process.env.GEMINI_API_KEY,
    openRouterConfigured: !!process.env.OPENROUTER_API_KEY,
    googleOAuthConfigured: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    ollamaConfigured: !!process.env.OLLAMA_BASE_URL
  };
}
