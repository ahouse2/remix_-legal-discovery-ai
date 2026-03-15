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
Analyze the following legal document content and generate a comprehensive knowledge graph in JSON format.
Extract the following:
1. "summary": A detailed summary of what this document contains.
2. "entities": A list of key entities (people, organizations, locations, concepts, documents).
   For each entity, provide:
   - "name": The primary name of the entity.
   - "type": "PERSON", "ORGANIZATION", "LOCATION", "DOCUMENT", "CONCEPT", or "OTHER".
   - "description": A brief description of who/what this is in the context of the document.
   - "properties": A key-value map of any specific properties (e.g., {"role": "CEO", "contact": "email@example.com"}).
3. "relationships": A list of explicit relationships between the extracted entities.
   For each relationship, provide:
   - "source": The exact name of the source entity.
   - "target": The exact name of the target entity.
   - "type": The type of relationship (e.g., "EMPLOYED_BY", "COMMUNICATED_WITH", "MENTIONS", "OWNS", "RELATED_TO", "AGREED_TO").
   - "description": A brief explanation of how they are related.
4. "events": A list of timeline events associated with the document.
   For each event, provide:
   - "date": The date in YYYY-MM-DD format (or approximate if unknown).
   - "description": What happened.
   - "involvedEntities": An array of entity names involved in this event.
5. "topics": A list of 3-5 legal topics, principles, or keywords relevant to this document.

Response format MUST be valid JSON matching this structure:
{
  "summary": "string",
  "entities": [{"name": "string", "type": "string", "description": "string", "properties": {"key": "value"}}],
  "relationships": [{"source": "string", "target": "string", "type": "string", "description": "string"}],
  "events": [{"date": "YYYY-MM-DD", "description": "string", "involvedEntities": ["string"]}],
  "topics": ["string"]
}
`;

const GRAPH_REFINEMENT_PROMPT = `
You are an expert data curator for a legal knowledge graph. Your task is to refine and improve the provided graph data (entities and relationships).
Perform the following tasks:
1. Entity Resolution: Identify duplicate entities (e.g., "John Doe" and "J. Doe") and merge them. Keep the most complete entity (update its description/properties if needed) and mark the others for deletion.
2. Standardization: Standardize entity types (PERSON, ORGANIZATION, LOCATION, DOCUMENT, CONCEPT, OTHER) and relationship types (e.g., EMPLOYED_BY, OWNS, RELATED_TO).
3. Relationship Inference: Infer missing relationships if obvious from descriptions.
4. Parameter & Query Optimization: If you notice any patterns that could be better represented by different Cypher structures or parameters, adjust the entity/relationship types to better fit optimal graph querying.

Return a JSON object with the following structure:
{
  "entitiesToUpdate": [
    {
      "id": 123,
      "name": "Standardized Name",
      "type": "Standardized Type",
      "description": "Merged/Improved description",
      "properties": {"key": "value"}
    }
  ],
  "entitiesToDelete": [124, 125],
  "newRelationships": [
    {
      "source": "Exact Name of Source Entity",
      "target": "Exact Name of Target Entity",
      "type": "STANDARDIZED_TYPE",
      "description": "Reason for relationship"
    }
  ],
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
    const ollamaModelName = config?.ollamaModel || process.env.OLLAMA_MODEL || 'llama3';
    const response = await ollama.chat({
      model: ollamaModelName,
      messages: [{ role: 'user', content: prompt }],
      format: 'json'
    });
    return JSON.parse(response.message.content);
  } else {
    // Gemini
    if (!geminiModel) throw new Error('Gemini API Key is missing.');
    const result = await geminiModel.generateContent({
      model: 'gemini-3.1-flash-lite-preview',
      contents: prompt,
      config: { responseMimeType: 'application/json' }
    });
    return JSON.parse(result.text);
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
      model: 'gemini-3.1-flash-lite-preview',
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
