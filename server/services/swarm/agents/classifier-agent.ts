/**
 * Classifier Agent - Intelligently categorizes documents before processing
 * Routes documents to optimal extraction strategy based on type and content
 */
import db, { swarmDB } from '../../db.js';

export interface DocumentClassification {
  documentType: 'legal-brief' | 'court-order' | 'contract' | 'correspondence' | 'evidence' | 'medical-record' | 'financial-record' | 'other';
  complexity: 'simple' | 'medium' | 'complex';
  languageComplexity: number; // 0-1 scale
  requiresOCR: boolean;
  isImageHeavy: boolean;
  containsTables: boolean;
  containsLegalCitations: boolean;
  recommendedStrategy: 'text' | 'structured' | 'image-analysis' | 'hybrid';
  estimatedProcessingTime: number; // seconds
  priority: 'low' | 'normal' | 'high' | 'urgent';
}

const LEGAL_KEYWORDS = [
  'plaintiff', 'defendant', 'petitioner', 'respondent', 'hereby', 'whereas',
  'pursuant to', 'california family code', 'section', 'subsection', 'counsel',
  'motion', 'order', 'judgment', 'decree', 'affidavit', 'declaration',
  'deposition', 'discovery', 'subpoena', 'complaint', 'answer'
];

const COURT_PATTERNS = [
  /\b\d{1,2}[A-Z]{2,3}\d{4,5}/, // Case numbers like "20STCV12345"
  /Cal\.\s?(?:Fam\.|Civ\.|Pen\.)?\s?Code\s?§?\s*\d+/i, // Code citations
  /\b\d+\s+[A-Z]\.\d+d+\s+\(\d{4th} Cir\.\s?\d{4}\)/, // Case citations
  /SUPERIOR COURT|COURT OF APPEALS|SUPREME COURT/i
];

export async function classifyDocument(fileId: string): Promise<DocumentClassification> {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId) as any;
  if (!file || !file.originalContent) {
    throw new Error(`File ${fileId} not found`);
  }

  const buffer = Buffer.from(file.originalContent);
  const mimeType = file.mimeType;
  const fileName = file.name.toLowerCase();

  // Quick classification based on filename and metadata
  let documentType: DocumentClassification['documentType'] = 'other';
  let priority: DocumentClassification['priority'] = 'normal';
  let recommendedStrategy: DocumentClassification['recommendedStrategy'] = 'text';

  // Filename-based classification
  if (fileName.includes('brief') || fileName.includes('memorandum')) {
    documentType = 'legal-brief';
    priority = 'high';
  } else if (fileName.includes('order') || fileName.includes('judgment') || fileName.includes('decree')) {
    documentType = 'court-order';
    priority = 'urgent';
    recommendedStrategy = 'structured';
  } else if (fileName.includes('contract') || fileName.includes('agreement')) {
    documentType = 'contract';
    recommendedStrategy = 'structured';
  } else if (fileName.includes('letter') || fileName.includes('email') || fileName.includes('correspondence')) {
    documentType = 'correspondence';
  } else if (fileName.includes('medical') || fileName.includes('health') || fileName.includes('record')) {
    documentType = 'medical-record';
    priority = 'high';
  } else if (fileName.includes('financial') || fileName.includes('bank') || fileName.includes('tax')) {
    documentType = 'financial-record';
    recommendedStrategy = 'structured';
  } else if (fileName.includes('exhibit') || fileName.includes('evidence') || fileName.includes('attachment')) {
    documentType = 'evidence';
    priority = 'high';
  }

  // Extract first 5KB for quick analysis
  const previewText = buffer.toString('utf-8', 0, Math.min(5000, buffer.length));
  
  // Check for legal citations
  const containsLegalCitations = COURT_PATTERNS.some(pattern => pattern.test(previewText)) ||
    LEGAL_KEYWORDS.some(keyword => previewText.toLowerCase().includes(keyword));

  if (containsLegalCitations && documentType === 'other') {
    documentType = 'legal-brief';
    priority = 'high';
  }

  // Detect complexity
  const wordCount = previewText.split(/\s+/).length;
  const avgWordLength = previewText.replace(/\s/g, '').length / Math.max(wordCount, 1);
  const sentenceCount = previewText.split(/[.!?]+/).length;
  const avgSentenceLength = wordCount / Math.max(sentenceCount, 1);

  let complexity: DocumentClassification['complexity'] = 'simple';
  let languageComplexity = 0.3;

  if (avgSentenceLength > 25 || avgWordLength > 6) {
    complexity = 'complex';
    languageComplexity = 0.8;
  } else if (avgSentenceLength > 15 || avgWordLength > 5) {
    complexity = 'medium';
    languageComplexity = 0.5;
  }

  // Detect if document needs OCR or has images
  const requiresOCR = mimeType.includes('image/') || 
    (mimeType === 'application/pdf' && previewText.length < 100);
  
  const isImageHeavy = mimeType.includes('image/') || 
    (file.size && file.size > 1024 * 1024 && previewText.length < 1000);

  // Estimate processing time
  const fullText = buffer.toString('utf-8');
  const estimatedProcessingTime = Math.ceil(fullText.length / 10000) * 2; // 2 seconds per 10k chars

  return {
    documentType,
    complexity,
    languageComplexity,
    requiresOCR,
    isImageHeavy,
    containsTables: fileName.includes('table') || fileName.includes('spreadsheet'),
    containsLegalCitations,
    recommendedStrategy,
    estimatedProcessingTime,
    priority
  };
}

export async function processClassificationTask(taskId: string, workerId: string) {
  try {
    const task = db.prepare('SELECT * FROM swarm_tasks WHERE id = ?').get(taskId) as any;
    if (!task) throw new Error(`Task ${taskId} not found`);

    swarmDB.updateProgress(taskId, 10);

    const classification = await classifyDocument(task.fileId);

    swarmDB.updateProgress(taskId, 90);

    // Update file with classification metadata
    db.prepare(`
      UPDATE files SET 
        metadata = json_insert(
          COALESCE(metadata, '{}'),
          '$.documentType', ?,
          '$.complexity', ?,
          '$.recommendedStrategy', ?,
          '$.priority', ?,
          '$.classifiedAt', ?
        )
      WHERE id = ?
    `).run(
      classification.documentType,
      classification.complexity,
      classification.recommendedStrategy,
      classification.priority,
      new Date().toISOString(),
      task.fileId
    );

    // Create extraction tasks based on classification
    const payload = JSON.parse(task.payload || '{}');
    
    swarmDB.createTask({
      id: `extract-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type: 'extraction',
      parentId: taskId,
      fileId: task.fileId,
      caseId: task.caseId,
      chunkIndex: 0,
      totalChunks: 1,
      payload: {
        ...payload,
        strategy: classification.recommendedStrategy,
        documentType: classification.documentType,
        complexity: classification.complexity
      },
      priority: classification.priority === 'urgent' ? 1 : 
                classification.priority === 'high' ? 2 : 
                classification.priority === 'normal' ? 3 : 4
    });

    swarmDB.completeTask(taskId, { classification });

    console.log(`[ClassifierAgent] Classified ${task.fileId} as ${classification.documentType} (${classification.complexity})`);
    return { success: true, classification };
  } catch (error: any) {
    console.error(`[ClassifierAgent] Error:`, error);
    swarmDB.failTask(taskId, error.message);
    return { success: false, error: error.message };
  }
}

export async function runClassifierWorker(workerId: string) {
  swarmDB.registerWorker(workerId, 'classifier');
  console.log(`[ClassifierAgent] Registered worker ${workerId}`);

  setInterval(() => {
    swarmDB.updateHeartbeat(workerId, 'idle');
  }, 10000);

  while (true) {
    try {
      const task = swarmDB.getNextTask('classify');
      
      if (task) {
        const claimed = swarmDB.claimTask(task.id, workerId);
        if (claimed) {
          await processClassificationTask(task.id, workerId);
        }
      } else {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error(`[ClassifierAgent] Worker error:`, error);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
}
