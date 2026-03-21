/**
 * Scraper Coordinator - Orchestrates All Scraper Agents
 * Manages priority queues, rate limiting, and coordination with convergence engine
 */

import { 
  searchCases, 
  fetchCaseById, 
  searchByCitation, 
  storeCaseInGraph,
  findMissingAuthorities,
  CourtListenerCase 
} from './courtlistener-agent.js';

import {
  fetchCaseDocket,
  downloadDocument,
  storeDocketInGraph,
  checkPacerBalance
} from './pacer-agent.js';

import {
  searchJudyRecords,
  fetchCaseDetails,
  storeJudyCaseInGraph
} from './judy-records-scraper.js';

import {
  searchUSC,
  fetchUSCSection,
  searchCFR,
  findStatutesByTopic,
  storeStatuteInGraph
} from './statute-scraper.js';

import {
  findRelevantRules,
  fetchFederalRules,
  storeRuleInGraph
} from './procedure-scraper.js';

export interface ScraperTask {
  id: string;
  type: 'case-law' | 'statute' | 'procedure' | 'citation-gap';
  priority: 'high' | 'medium' | 'low';
  source: 'courtlistener' | 'pacer' | 'judy' | 'usc' | 'cfr';
  query: string;
  metadata?: any;
  status: 'pending' | 'in-progress' | 'completed' | 'failed';
  createdAt: Date;
  completedAt?: Date;
}

interface ScraperStats {
  totalScraped: number;
  bySource: Record<string, number>;
  byType: Record<string, number>;
  lastScrapeAt: Date | null;
}

const taskQueue: ScraperTask[] = [];
let isProcessing = false;
const stats: ScraperStats = {
  totalScraped: 0,
  bySource: {},
  byType: {},
  lastScrapeAt: null
};

export async function queueScraperTask(task: Omit<ScraperTask, 'id' | 'status' | 'createdAt'>): Promise<string> {
  const taskId = `task-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  
  const newTask: ScraperTask = {
    ...task,
    id: taskId,
    status: 'pending',
    createdAt: new Date()
  };
  
  // Insert based on priority
  const priorityOrder = { high: 0, medium: 1, low: 2 };
  const insertIndex = taskQueue.findIndex(t => priorityOrder[t.priority] > priorityOrder[newTask.priority]);
  
  if (insertIndex === -1) {
    taskQueue.push(newTask);
  } else {
    taskQueue.splice(insertIndex, 0, newTask);
  }
  
  console.log(`[Scraper] Queued ${newTask.type} task (${newTask.priority}): ${newTask.query}`);
  
  // Start processing if not already running
  if (!isProcessing) {
    processQueue();
  }
  
  return taskId;
}

async function processQueue() {
  if (isProcessing || taskQueue.length === 0) return;
  
  isProcessing = true;
  
  while (taskQueue.length > 0) {
    const task = taskQueue.shift();
    if (!task) continue;
    
    task.status = 'in-progress';
    console.log(`[Scraper] Processing task ${task.id}: ${task.query}`);
    
    try {
      await executeTask(task);
      task.status = 'completed';
      task.completedAt = new Date();
      
      // Update stats
      stats.totalScraped++;
      stats.bySource[task.source] = (stats.bySource[task.source] || 0) + 1;
      stats.byType[task.type] = (stats.byType[task.type] || 0) + 1;
      stats.lastScrapeAt = new Date();
      
    } catch (error: any) {
      console.error(`[Scraper] Task ${task.id} failed:`, error.message);
      task.status = 'failed';
    }
  }
  
  isProcessing = false;
}

async function executeTask(task: ScraperTask): Promise<void> {
  switch (task.type) {
    case 'case-law':
      await executeCaseLawTask(task);
      break;
    case 'statute':
      await executeStatuteTask(task);
      break;
    case 'procedure':
      await executeProcedureTask(task);
      break;
    case 'citation-gap':
      await executeCitationGapTask(task);
      break;
  }
}

async function executeCaseLawTask(task: ScraperTask): Promise<void> {
  const ownerId = task.metadata?.ownerId || 'local-user';
  
  switch (task.source) {
    case 'courtlistener':
      const cases = await searchCases({ query: task.query, limit: 20 });
      for (const caseData of cases) {
        await storeCaseInGraph(caseData, ownerId);
      }
      break;
      
    case 'pacer':
      const [caseNumber, court] = task.query.split('|');
      const docket = await fetchCaseDocket(caseNumber.trim(), court.trim());
      if (docket) {
        await storeDocketInGraph(docket, ownerId);
      }
      break;
      
    case 'judy':
      const results = await searchJudyRecords({ partyName: task.query });
      for (const result of results.slice(0, 5)) {
        await storeJudyCaseInGraph(result, ownerId);
      }
      break;
  }
}

async function executeStatuteTask(task: ScraperTask): Promise<void> {
  const ownerId = task.metadata?.ownerId || 'local-user';
  
  switch (task.source) {
    case 'usc':
      const statutes = await searchUSC({ query: task.query });
      for (const statute of statutes) {
        await storeStatuteInGraph(statute, ownerId);
      }
      break;
      
    case 'cfr':
      const regulations = await searchCFR({ query: task.query });
      for (const reg of regulations) {
        await storeStatuteInGraph(reg, ownerId);
      }
      break;
      
    default:
      // For statute tasks, default to USC search
      const statutesDefault = await searchUSC({ query: task.query });
      for (const statute of statutesDefault) {
        await storeStatuteInGraph(statute, ownerId);
      }
  }
}

async function executeProcedureTask(task: ScraperTask): Promise<void> {
  const ownerId = task.metadata?.ownerId || 'local-user';
  
  const rules = await findRelevantRules(task.query, task.metadata?.court || 'Federal');
  for (const rule of rules) {
    await storeRuleInGraph(rule, ownerId);
  }
}

async function executeCitationGapTask(task: ScraperTask): Promise<void> {
  const ownerId = task.metadata?.ownerId || 'local-user';
  const citations = task.metadata?.citations || [];
  
  // Find which citations are missing from graph
  const missing = await findMissingAuthorities(citations, ownerId);
  
  // Scrape missing citations from CourtListener
  for (const citation of missing) {
    const cases = await searchByCitation(citation);
    for (const caseData of cases) {
      await storeCaseInGraph(caseData, ownerId);
    }
  }
  
  console.log(`[Scraper] Filled ${missing.length} citation gaps`);
}

export async function triggerScraperForLegalTheory(
  legalTheory: string,
  ownerId: string = 'local-user'
): Promise<{ tasksQueued: number }> {
  console.log(`[Scraper] Triggering scraper for legal theory: ${legalTheory}`);
  
  const tasksQueued: string[] = [];
  
  // Queue case law search
  tasksQueued.push(await queueScraperTask({
    type: 'case-law',
    priority: 'high',
    source: 'courtlistener',
    query: legalTheory,
    metadata: { ownerId }
  }));
  
  // Queue statute search
  tasksQueued.push(await queueScraperTask({
    type: 'statute',
    priority: 'medium',
    source: 'usc',
    query: legalTheory,
    metadata: { ownerId }
  }));
  
  // Queue procedure search
  tasksQueued.push(await queueScraperTask({
    type: 'procedure',
    priority: 'medium',
    source: 'frlp',
    query: legalTheory,
    metadata: { ownerId }
  }));
  
  return { tasksQueued: tasksQueued.length };
}

export async function getScraperStatus(): Promise<{
  queueLength: number;
  isProcessing: boolean;
  stats: ScraperStats;
  recentTasks: ScraperTask[];
}> {
  return {
    queueLength: taskQueue.length,
    isProcessing,
    stats,
    recentTasks: [] // Would need to store completed tasks in DB
  };
}

export async function clearScraperQueue(): Promise<void> {
  taskQueue.splice(0, taskQueue.length);
  console.log('[Scraper] Queue cleared');
}

// Export for API routes
export default {
  queueScraperTask,
  triggerScraperForLegalTheory,
  getScraperStatus,
  clearScraperQueue
};
