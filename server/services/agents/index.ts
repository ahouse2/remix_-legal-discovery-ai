/**
 * Legal Discovery AI - Agent System
 * Multi-agent architecture for legal research and document processing
 */

// Core agent system
export { LegalResearchAgent } from './legal-research-agent.js';
export type { LegalResearchQuery, LegalResearchResult } from './legal-research-agent.js';

// Specialized scrapers
export * from './scrapers/index.js';
