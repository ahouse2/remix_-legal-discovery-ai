/**
 * Classifier Worker - Routes documents to specialized processing pipelines
 * Analyzes file type, content preview, and metadata to determine optimal processing strategy
 */

import db, { swarmDB } from '../db.js';

export interface ClassificationResult {
  documentType: 'legal' | 'financial' | 'correspondence' | 'evidence' | 'administrative' | 'unknown';
  requiresOCR: boolean;
  requiresVision: boolean;
  extractionStrategy: 'text' | 'structured' | 'image-analysis' | 'hybrid';
  priority: 'high' | 'medium' | 'low';
  estimatedChunks: number;
}

const DOCUMENT_TYPE_PATTERNS: Record<string, RegExp[]> = {
  legal: [
    /court/i, /plaintiff/i, /defendant/i, /attorney/i, /law/i, /legal/i,
    /complaint/i, /motion/i, /verdict/i, /judgment/i, /deposition/i,
    /affidavit/i, /subpoena/i, /brief/i, /petition/i
  ],
  financial: [
    /bank/i, /account/i, /transaction/i, /payment/i, /invoice/i,
    /receipt/i, /tax/i, /audit/i, /balance/i, /statement/i
  ],
  correspondence: [
    /email/i, /letter/i, /memo/i, /message/i, /correspondence/i,
    /communication/i
  ],
  evidence: [
    /exhibit/i, /evidence/i, /photo/i, /photograph/i, /documentation/i
  ],
  administrative: [
    /form/i, /application/i, /registration/i, /license/i, /permit/i,
    /certificate/i, /report/i
  ]
};

export async function classifyDocument(
  fileId: string,
  fileName: string,
  mimeType: string,
  textPreview?: string
): Promise<ClassificationResult> {
  const result: ClassificationResult = {
    documentType: 'unknown',
    requiresOCR: false,
    requiresVision: false,
    extractionStrategy: 'text',
    priority: 'medium',
    estimatedChunks: 1
  };

  // Determine if OCR is needed
  if (mimeType.includes('image/') || 
      mimeType === 'application/pdf' || 
      mimeType === 'application/vnd.google-apps.document') {
    result.requiresOCR = true;
  }

  // Determine if vision analysis is needed
  if (mimeType.includes('image/') || 
      mimeType.includes('application/pdf')) {
    result.requiresVision = true;
  }

  // Classify document type based on filename and content
  const nameScore: Record<string, number> = {
    legal: 0,
    financial: 0,
    correspondence: 0,
    evidence: 0,
    administrative: 0
  };

  // Score based on filename
  for (const [type, patterns] of Object.entries(DOCUMENT_TYPE_PATTERNS)) {
    for (const pattern of patterns) {
      if (pattern.test(fileName)) {
        nameScore[type] += 2;
      }
    }
  }

  // Score based on text preview
  if (textPreview) {
    for (const [type, patterns] of Object.entries(DOCUMENT_TYPE_PATTERNS)) {
      for (const pattern of patterns) {
        if (pattern.test(textPreview)) {
          nameScore[type] += 1;
        }
      }
    }
  }

  // Determine highest scoring type
  let maxScore = 0;
  for (const [type, score] of Object.entries(nameScore)) {
    if (score > maxScore) {
      maxScore = score;
      result.documentType = type as any;
    }
  }

  // Set extraction strategy
  if (result.requiresVision && result.requiresOCR) {
    result.extractionStrategy = 'hybrid';
  } else if (result.requiresVision) {
    result.extractionStrategy = 'image-analysis';
  } else if (mimeType === 'application/json' || mimeType.includes('spreadsheet')) {
    result.extractionStrategy = 'structured';
  } else {
    result.extractionStrategy = 'text';
  }

  // Set priority based on document type
  if (result.documentType === 'legal' || result.documentType === 'evidence') {
    result.priority = 'high';
  } else if (result.documentType === 'financial' || result.documentType === 'correspondence') {
    result.priority = 'medium';
  } else {
    result.priority = 'low';
  }

  // Estimate chunks based on file size/type (simplified - would use actual size in production)
  if (textPreview && textPreview.length > 50000) {
    result.estimatedChunks = Math.ceil(textPreview.length / 40000);
  }

  return result;
}

export async function processClassificationTask(taskId: string, workerId: string) {
  try {
    // Get task details
    const task = db.prepare('SELECT * FROM swarm_tasks WHERE id = ?').get(taskId) as any;
    if (!task) throw new Error(`Task ${taskId} not found`);

    swarmDB.updateProgress(taskId, 10);

    // Get file metadata
    const file = db.prepare('SELECT * FROM files WHERE id = ?').get(task.fileId) as any;
    if (!file) throw new Error(`File ${task.fileId} not found`);

    swarmDB.updateProgress(taskId, 30);

    // Extract text preview if available
    let textPreview: string | undefined;
    if (file.originalContent) {
      const buffer = Buffer.from(file.originalContent);
      if (buffer.length < 10000) {
        textPreview = buffer.toString('utf-8').substring(0, 5000);
      }
    }

    swarmDB.updateProgress(taskId, 50);

    // Classify the document
    const classification = await classifyDocument(
      task.fileId,
      file.name,
      file.mimeType,
      textPreview
    );

    swarmDB.updateProgress(taskId, 80);

    // Create sub-tasks for specialized workers based on classification
    const subTasks: string[] = [];
    
    // Always create extraction task
    const extractTaskId = `extract-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    swarmDB.createTask({
      id: extractTaskId,
      type: 'extract',
      parentId: taskId,
      fileId: task.fileId,
      caseId: task.caseId,
      payload: {
        strategy: classification.extractionStrategy,
        documentType: classification.documentType
      },
      priority: classification.priority === 'high' ? 10 : classification.priority === 'medium' ? 5 : 1
    });
    subTasks.push(extractTaskId);

    // Create vision task if needed
    if (classification.requiresVision) {
      const visionTaskId = `vision-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      swarmDB.createTask({
        id: visionTaskId,
        type: 'vision',
        parentId: taskId,
        fileId: task.fileId,
        caseId: task.caseId,
        payload: {
          requiresOCR: classification.requiresOCR,
          documentType: classification.documentType
        },
        priority: classification.priority === 'high' ? 10 : classification.priority === 'medium' ? 5 : 1
      });
      subTasks.push(visionTaskId);
    }

    swarmDB.updateProgress(taskId, 95);

    // Complete classification task
    swarmDB.completeTask(taskId, {
      classification,
      subTasks,
      totalSubTasks: subTasks.length
    });

    console.log(`[ClassifierWorker] Completed classification for file ${file.name}`, classification);
    
    return { success: true, classification, subTasks };
  } catch (error: any) {
    console.error(`[ClassifierWorker] Error processing task ${taskId}:`, error);
    swarmDB.failTask(taskId, error.message);
    return { success: false, error: error.message };
  }
}

export async function registerClassifierWorker(workerId: string) {
  swarmDB.registerWorker(workerId, 'classifier');
  console.log(`[ClassifierWorker] Registered worker ${workerId}`);
  
  // Start heartbeat
  setInterval(() => {
    swarmDB.updateHeartbeat(workerId, 'idle');
  }, 10000);
}

export async function runClassifierWorker(workerId: string) {
  registerClassifierWorker(workerId);
  console.log(`[ClassifierWorker] Starting worker loop for ${workerId}`);

  while (true) {
    try {
      // Look for classification tasks
      const task = swarmDB.getNextTask('classify');
      
      if (task) {
        const claimed = swarmDB.claimTask(task.id, workerId);
        if (claimed) {
          console.log(`[ClassifierWorker] Processing task ${task.id}`);
          await processClassificationTask(task.id, workerId);
        }
      } else {
        // No tasks, wait before polling again
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error(`[ClassifierWorker] Error in worker loop:`, error);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
}
