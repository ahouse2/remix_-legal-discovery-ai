import { GoogleGenAI } from "@google/genai";
import { Ollama } from 'ollama';
import mammoth from 'mammoth';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const pdf = require('pdf-parse');

const llmProvider = process.env.LLM_PROVIDER || 'gemini';
const ollamaBaseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const ollamaModel = process.env.OLLAMA_MODEL || 'llama3';
const ollamaEmbeddingModel = process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text';

const openRouterApiKey = process.env.OPENROUTER_API_KEY;
const openRouterModel = process.env.OPENROUTER_MODEL || 'google/gemini-2.0-flash-001';

const geminiApiKey = process.env.GEMINI_API_KEY;
let geminiModel: any = null;

if (geminiApiKey) {
  const ai = new GoogleGenAI({ apiKey: geminiApiKey });
  geminiModel = ai.models;
}

const ollama = new Ollama({ host: ollamaBaseUrl });

export interface AnalysisResult {
  summary: string;
  entities: {
    name: string;
    type: string;
    description?: string;
    properties?: Record<string, string>;
  }[];
  relationships: {
    source: string;
    target: string;
    type: string;
    description?: string;
  }[];
  events: {
    date: string;
    description: string;
    involvedEntities?: string[];
  }[];
  topics: string[];
  embedding: number[];
}

export interface RefinementResult {
  entitiesToUpdate: {
    id: number;
    name: string;
    type: string;
    description?: string;
    properties?: Record<string, string>;
  }[];
  entitiesToDelete: number[];
  newRelationships: {
    source: string;
    target: string;
    type: string;
    description?: string;
  }[];
  relationshipsToDelete: number[];
}

export interface LLMConfig {
  llmProvider?: string;
  ollamaModel?: string;
  openRouterModel?: string;
  openRouterApiKey?: string;
}

const GRAPH_EXTRACTION_PROMPT = `
You are a Senior Legal Discovery Analyst. Analyze the following legal document content and extract intelligence into a structured knowledge graph (JSON).

Your analysis must prioritize "Actionable Intelligence" for building a legal case.

Extract the following:
1. "summary": A detailed, narrative summary of the document's legal significance. Highlight key findings, potential liabilities, or exculpatory evidence.
2. "entities": Key people, organizations, locations, and documents.
   For each entity, provide:
   - "name": Standardized name.
   - "type": "PERSON", "ORGANIZATION", "LOCATION", "DOCUMENT", "EVIDENCE", "CLAIM", or "PRINCIPLE".
   - "description": Their specific role or relevance to the legal theory.
   - "properties": Key-value details (e.g., {"role": "Signatory", "credibility": "High", "authority": "Manager"}).
3. "relationships": Explicit and inferred connections.
   For each relationship, provide:
   - "source": Source entity name.
   - "target": Target entity name.
   - "type": Specific legal/business relationship (e.g., "REPORTED_TO", "SIGNEE_OF", "CONTRADICTS", "CORROBORATES", "BREACHED").
   - "description": Narrative evidence for this connection.
4. "events": Timeline events with legal weight.
   For each event, provide:
   - "date": YYYY-MM-DD (approximate if needed).
   - "description": What happened and its impact on the case claims.
   - "involvedEntities": Array of entity names.
5. "topics": Thematic legal categories (e.g., "Negligence", "Due Diligence", "Compliance").

Response MUST be valid JSON.
`;

const GRAPH_REFINEMENT_PROMPT = `
You are a Lead Legal Architect. Refine the provided knowledge graph data to maximize its "Truth Value" and "Strategic Utility."

Tasks:
1. "Cross-Document Synthesis": Link entities and facts across different file sources. If a person in one file is an organization's CEO in another, merge them and update properties to reflect the total known context.
2. "Conflict Resolution": Identify and flag contradictions between entities or events from different sources. Use "CONTRADICTS" relationship type.
3. "Entity Normalization": Standardize names (e.g., "IBM" and "International Business Machines") based on high-confidence matching.
4. "Inferred Intelligence": Infer missing relationships that are strategically obvious (e.g., if A works for B, and B signed C, then A likely has knowledge of C).

Return a JSON object:
{
  "entitiesToUpdate": [{"id": 123, "name": "New Name", "type": "TYPE", "description": "Combined Context", "properties": {}}],
  "entitiesToDelete": [124],
  "newRelationships": [{"source": "Name", "target": "Name", "type": "REL_TYPE", "description": "Inferred reason"}],
  "relationshipsToDelete": [456]
}
`;

export async function refineGraph(
  entities: any[],
  relationships: any[],
  config?: LLMConfig
): Promise<RefinementResult> {
  const provider = config?.llmProvider || process.env.LLM_PROVIDER || 'gemini';
  console.log(`Refining graph with ${provider}...`);
  
  const prompt = `
    ${GRAPH_REFINEMENT_PROMPT}

    Entities:
    ${JSON.stringify(entities, null, 2)}

    Relationships:
    ${JSON.stringify(relationships, null, 2)}
  `;

  if (provider === 'openrouter') {
    const apiKey = config?.openRouterApiKey || process.env.OPENROUTER_API_KEY;
    const model = config?.openRouterModel || process.env.OPENROUTER_MODEL || 'google/gemini-2.0-flash-001';
    if (!apiKey) throw new Error('OpenRouter API Key is missing');

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: model,
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' }
      })
    });
    const data = await response.json();
    if (data.error) throw new Error(`OpenRouter Error: ${data.error.message}`);
    return JSON.parse(data.choices[0].message.content);
  } else if (provider === 'ollama') {
    console.log('Refining graph with ollama...');
    const ollamaModelName = config?.ollamaModel || process.env.OLLAMA_MODEL || 'llama3';
    try {
      const response = await ollama.chat({
        model: ollamaModelName,
        messages: [{ role: 'user', content: prompt }],
        format: 'json'
      });
      console.log('Ollama refinement response received.');
      return JSON.parse(response.message.content);
    } catch (err: any) {
      console.error('Ollama refinement failed:', err.message);
      throw err;
    }
  } else {
    // Gemini
    if (!geminiModel) throw new Error('Gemini API Key is missing.');
    const result = await geminiModel.generateContent({
      model: 'gemini-2.0-flash-lite-preview',
      contents: prompt,
      config: { responseMimeType: 'application/json' }
    });
    return JSON.parse(result.text);
  }
}

/**
 * Generate text embeddings using configured provider
 */
export async function embedText(text: string): Promise<number[]> {
  const provider = process.env.LLM_PROVIDER || 'gemini';
  
  try {
    if (provider === 'openrouter') {
      const apiKey = process.env.OPENROUTER_API_KEY;
      if (!apiKey) throw new Error('OpenRouter API Key missing');
      
      const response = await fetch('https://openrouter.ai/api/v1/embeddings', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'nomic-ai/nomic-embed-text-v1.5',
          input: text
        })
      });
      
      const data = await response.json();
      if (data.error) throw new Error(data.error.message);
      return data.data?.[0]?.embedding || [];
    }
    
    if (provider === 'ollama') {
      const embeddingResult = await ollama.embeddings({
        model: ollamaEmbeddingModel,
        prompt: text
      });
      return embeddingResult.embedding;
    }
    
    // Default: Gemini
    if (!geminiModel) throw new Error('Gemini model not initialized');
    
    const embeddingResult = await geminiModel.embedContent({
      model: 'text-embedding-004',
      contents: { parts: [{ text }] }
    });
    
    return embeddingResult.embeddings?.[0]?.values || [];
  } catch (error: any) {
    console.error('[embedText] Error:', error.message);
    throw error;
  }
}

export async function fetchOpenRouterModels(apiKey?: string) {
  const key = apiKey || process.env.OPENROUTER_API_KEY;
  if (!key) return [];
  try {
    const response = await fetch('https://openrouter.ai/api/v1/models', {
      headers: {
        'Authorization': `Bearer ${key}`,
      }
    });
    const data = await response.json();
    return data.data || [];
  } catch (error) {
    console.error('Failed to fetch OpenRouter models:', error);
    return [];
  }
}

async function extractText(buffer: Buffer, mimeType: string): Promise<string> {
  try {
    if (mimeType === 'application/pdf') {
      const data = await pdf(buffer);
      return data.text;
    } else if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      const result = await mammoth.extractRawText({ buffer });
      return result.value;
    } else if (mimeType.startsWith('text/') || mimeType === 'application/json') {
      return buffer.toString('utf-8');
    }
  } catch (e) {
    console.error(`Error extracting text from ${mimeType}:`, e);
  }
  return '';
}

export async function analyzeDocument(
  fileDataBuffer: Buffer,
  mimeType: string,
  name: string,
  config?: LLMConfig
): Promise<AnalysisResult> {
  const provider = config?.llmProvider || process.env.LLM_PROVIDER || 'gemini';
  console.log(`Analyzing document ${name} with ${provider}...`);
  
  if (provider === 'ollama') {
    return analyzeWithOllama(fileDataBuffer, mimeType, name, config);
  } else if (provider === 'openrouter') {
    try {
      return await analyzeWithOpenRouter(fileDataBuffer, mimeType, name, config);
    } catch (error: any) {
      console.warn(`OpenRouter analysis failed for ${name}, falling back to Ollama locally:`, error.message);
      return analyzeWithOllama(fileDataBuffer, mimeType, name, config);
    }
  } else {
    try {
      return await analyzeWithGemini(fileDataBuffer, mimeType, name);
    } catch (error: any) {
      console.warn(`Gemini analysis failed for ${name}, falling back to Ollama locally:`, error.message);
      return analyzeWithOllama(fileDataBuffer, mimeType, name, config);
    }
  }
}

async function analyzeWithOpenRouter(
  fileDataBuffer: Buffer,
  mimeType: string,
  name: string,
  config?: LLMConfig
): Promise<AnalysisResult> {
  const text = await extractText(fileDataBuffer, mimeType);
  if (!text) {
    return { 
      summary: `Could not extract text from ${name}.`, 
      entities: [], 
      relationships: [],
      events: [], 
      topics: [], 
      embedding: [] 
    };
  }

  const apiKey = config?.openRouterApiKey || process.env.OPENROUTER_API_KEY;
  const model = config?.openRouterModel || process.env.OPENROUTER_MODEL || 'google/gemini-2.0-flash-001';

  if (!apiKey) {
    throw new Error('OpenRouter API Key is missing');
  }

  const prompt = `
    ${GRAPH_EXTRACTION_PROMPT}

    Document Content:
    ${text.substring(0, 100000)}
  `;

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
      'X-Title': 'Legal Discovery App'
    },
    body: JSON.stringify({
      model: model,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' }
    })
  });

  const data = await response.json();
  if (data.error) {
    throw new Error(`OpenRouter Error: ${data.error.message || JSON.stringify(data.error)}`);
  }
  const content = data.choices[0].message.content;
  const analysis = JSON.parse(content);

  // Generate embedding using OpenRouter
  let embedding: number[] = [];
  try {
    const embeddingResponse = await fetch('https://openrouter.ai/api/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
        'X-Title': 'Legal Discovery App'
      },
      body: JSON.stringify({
        model: 'nomic-ai/nomic-embed-text-v1.5',
        input: analysis.summary || name
      })
    });
    
    const embeddingData = await embeddingResponse.json();
    if (embeddingData.error) {
      console.warn(`OpenRouter Embedding Error: ${embeddingData.error.message || JSON.stringify(embeddingData.error)}`);
    } else {
      embedding = embeddingData.data?.[0]?.embedding || [];
    }
  } catch (e) {
    console.warn('OpenRouter embedding generation failed:', e);
  }

  return {
    summary: analysis.summary || `Analyzed content of ${name}.`,
    entities: analysis.entities || [],
    relationships: analysis.relationships || [],
    events: analysis.events || [],
    topics: analysis.topics || [],
    embedding
  };
}

async function analyzeWithOllama(
  fileDataBuffer: Buffer,
  mimeType: string,
  name: string,
  config?: LLMConfig
): Promise<AnalysisResult> {
  const text = await extractText(fileDataBuffer, mimeType);
  if (!text) {
    console.warn(`Could not extract text from ${name} (${mimeType}) for Ollama analysis.`);
    // Fallback to minimal analysis
    return { 
      summary: `Could not extract text from ${name}.`, 
      entities: [], 
      relationships: [],
      events: [], 
      topics: [], 
      embedding: [] 
    };
  }

  const model = config?.ollamaModel || ollamaModel;

  const prompt = `
    ${GRAPH_EXTRACTION_PROMPT}

    Document Content:
    ${text.substring(0, 50000)} // Limit context window to avoid overflow
  `;

  try {
    const response = await ollama.generate({
      model: model,
      prompt: prompt,
      format: 'json',
      stream: false
    });

    let analysis: any = {};
    try {
      analysis = JSON.parse(response.response);
    } catch (e) {
      console.error('Failed to parse Ollama response:', response.response);
      // Try to extract JSON from text if it's wrapped in markdown
      const match = response.response.match(/```json([\s\S]*?)```/);
      if (match) {
        try {
          analysis = JSON.parse(match[1]);
        } catch (e2) {
          console.error('Failed to parse extracted JSON:', match[1]);
        }
      }
    }
    
    // Generate embedding
    let embedding: number[] = [];
    try {
      const embeddingResult = await ollama.embeddings({
        model: ollamaEmbeddingModel,
        prompt: analysis.summary || name
      });
      embedding = embeddingResult.embedding;
    } catch (e) {
      console.warn('Ollama embedding generation failed:', e);
    }

    return {
      summary: analysis.summary || `Analyzed content of ${name}.`,
      entities: analysis.entities || [],
      relationships: analysis.relationships || [],
      events: analysis.events || [],
      topics: analysis.topics || [],
      embedding
    };
  } catch (error) {
    console.error('Ollama analysis failed:', error);
    throw error;
  }
}

async function analyzeWithGemini(
  fileDataBuffer: Buffer,
  mimeType: string,
  name: string
): Promise<AnalysisResult> {
  if (!geminiModel) {
    throw new Error('Gemini API Key is missing. Please configure it in the environment.');
  }
  const base64Data = Buffer.from(fileDataBuffer).toString('base64');
    
  const prompt = `
    ${GRAPH_EXTRACTION_PROMPT}
  `;

  try {
    const result = await geminiModel.generateContent({
      model: 'gemini-2.0-flash-lite-preview',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType,
              data: base64Data
            }
          },
          { text: prompt }
        ]
      },
      config: { responseMimeType: 'application/json' }
    });

    const responseText = result.text;
    const analysis = JSON.parse(responseText || '{}');

    // Generate embeddings for the summary
    let embedding: number[] = [];
    try {
      const embeddingResult = await geminiModel.embedContent({
        model: 'text-embedding-004',
        contents: { parts: [{ text: analysis.summary || name }] }
      });
      embedding = embeddingResult.embeddings?.[0]?.values || [];
    } catch (e) {
      console.warn('Embedding generation failed:', e);
    }

    return {
      summary: analysis.summary || `Analyzed content of ${name}.`,
      entities: analysis.entities || [],
      relationships: analysis.relationships || [],
      events: analysis.events || [],
      topics: analysis.topics || [],
      embedding
    };
  } catch (error) {
    console.error('Gemini analysis failed:', error);
    throw error;
  }
}
