/**
 * Vision Worker - Handles OCR and image analysis for documents
 * Processes images, PDFs with scanned content, and extracts visual information
 */

import db, { swarmDB } from '../db.js';
import { GoogleGenAI } from '@google/genai';

const geminiApiKey = process.env.GEMINI_API_KEY;
let geminiModel: any = null;

if (geminiApiKey) {
  const ai = new GoogleGenAI({ apiKey: geminiApiKey });
  geminiModel = ai.models;
}

export interface VisionResult {
  ocrText: string;
  description: string;
  detectedObjects: string[];
  textDetections: Array<{
    text: string;
    confidence: number;
    boundingBox?: any;
  }>;
  metadata: Record<string, any>;
}

const VISION_ANALYSIS_PROMPT = `
Analyze this document image and provide:
1. Full OCR text extraction (all visible text)
2. A detailed description of what's shown in the image
3. List of detected objects, people, or elements
4. Any text found with locations if possible

Respond in JSON format:
{
  "ocrText": "string - all extracted text",
  "description": "string - detailed description",
  "detectedObjects": ["array of detected elements"],
  "textDetections": [{"text": "string", "confidence": 0.95}]
}
`;

async function analyzeWithGeminiVision(buffer: Buffer, mimeType: string): Promise<VisionResult> {
  if (!geminiModel) {
    throw new Error('Gemini API Key required for vision analysis');
  }

  const base64Data = buffer.toString('base64');

  try {
    const result = await geminiModel.generateContent({
      model: 'gemini-2.0-flash-exp', // Vision-capable model
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType,
              data: base64Data
            }
          },
          { text: VISION_ANALYSIS_PROMPT }
        ]
      },
      config: { 
        responseMimeType: 'application/json',
        temperature: 0.1 // Low temperature for accurate OCR
      }
    });

    const response = JSON.parse(result.text);
    
    return {
      ocrText: response.ocrText || '',
      description: response.description || '',
      detectedObjects: response.detectedObjects || [],
      textDetections: response.textDetections || [],
      metadata: {
        model: 'gemini-2.0-flash-exp',
        processedAt: new Date().toISOString()
      }
    };
  } catch (error: any) {
    console.error('Gemini vision analysis failed:', error);
    throw error;
  }
}

async function performOCR(buffer: Buffer, mimeType: string): Promise<string> {
  // For now, use Gemini vision for OCR
  // In production, could integrate dedicated OCR services like Tesseract.js or Google Cloud Vision
  const visionResult = await analyzeWithGeminiVision(buffer, mimeType);
  return visionResult.ocrText;
}

export async function analyzeImage(
  fileId: string,
  requiresOCR: boolean = true
): Promise<VisionResult> {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId) as any;
  if (!file || !file.originalContent) {
    throw new Error(`File ${fileId} not found or has no content`);
  }

  const buffer = Buffer.from(file.originalContent);
  const mimeType = file.mimeType;

  // Handle multi-page PDFs by processing first page only for now
  // Production implementation would split PDF into pages and process each
  let processBuffer = buffer;
  let processMimeType = mimeType;

  if (mimeType === 'application/pdf') {
    // For PDFs, we'd extract individual pages here
    // For now, treat the whole PDF (vision models can handle multi-page)
    console.log(`[VisionWorker] Processing PDF with vision analysis`);
  }

  const result = await analyzeWithGeminiVision(processBuffer, processMimeType);

  return {
    ...result,
    metadata: {
      ...result.metadata,
      fileName: file.name,
      fileSize: buffer.length,
      requiresOCR
    }
  };
}

export async function processVisionTask(taskId: string, workerId: string) {
  try {
    const task = db.prepare('SELECT * FROM swarm_tasks WHERE id = ?').get(taskId) as any;
    if (!task) throw new Error(`Task ${taskId} not found`);

    swarmDB.updateProgress(taskId, 10);

    const payload = JSON.parse(task.payload || '{}');
    const requiresOCR = payload.requiresOCR !== false;
    const documentType = payload.documentType;

    swarmDB.updateProgress(taskId, 30);

    // Perform vision analysis
    const visionResult = await analyzeImage(task.fileId, requiresOCR);

    swarmDB.updateProgress(taskId, 70);

    // If OCR was performed, merge with existing text extraction
    if (requiresOCR && visionResult.ocrText) {
      // Update the file with OCR text for downstream processing
      const file = db.prepare('SELECT * FROM files WHERE id = ?').get(task.fileId) as any;
      
      // Store OCR results separately to preserve original content
      const ocrMetadata = {
        ocrText: visionResult.ocrText,
        ocrProcessed: true,
        ocrCompletedAt: new Date().toISOString()
      };

      swarmDB.updateProgress(taskId, 90);

      swarmDB.completeTask(taskId, {
        ...visionResult,
        mergedWithExtraction: true,
        ocrMetadata
      });

      console.log(`[VisionWorker] Completed vision analysis for ${file.name}`, {
        ocrLength: visionResult.ocrText.length,
        objectsDetected: visionResult.detectedObjects.length
      });
    } else {
      swarmDB.completeTask(taskId, visionResult);
      console.log(`[VisionWorker] Completed image analysis for task ${taskId}`);
    }

    return { success: true, visionResult };
  } catch (error: any) {
    console.error(`[VisionWorker] Error processing task ${taskId}:`, error);
    swarmDB.failTask(taskId, error.message);
    return { success: false, error: error.message };
  }
}

export async function registerVisionWorker(workerId: string) {
  swarmDB.registerWorker(workerId, 'vision');
  console.log(`[VisionWorker] Registered worker ${workerId}`);

  setInterval(() => {
    swarmDB.updateHeartbeat(workerId, 'idle');
  }, 10000);
}

export async function runVisionWorker(workerId: string) {
  registerVisionWorker(workerId);
  console.log(`[VisionWorker] Starting worker loop for ${workerId}`);

  while (true) {
    try {
      const task = swarmDB.getNextTask('vision');
      
      if (task) {
        const claimed = swarmDB.claimTask(task.id, workerId);
        if (claimed) {
          console.log(`[VisionWorker] Processing task ${task.id}`);
          await processVisionTask(task.id, workerId);
        }
      } else {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error(`[VisionWorker] Error in worker loop:`, error);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
}
