import express from 'express';
import { geminiModel } from '../services/gemini.js';
import { getSession } from '../services/neo4j.js';
import db from '../services/db.js';

const router = express.Router();

// GET / - Return agent configuration
router.get('/', async (req, res) => {
  try {
    res.json({
      agents: [
        { name: 'Discovery Agent', description: 'Queries knowledge graph for entity extraction', status: 'available' },
        { name: 'Legal Research Agent', description: 'Searches statutes, regulations, and case law', status: 'available' },
        { name: 'Jurisdiction Specialist', description: 'Identifies jurisdiction and local rules', status: 'available' },
        { name: 'Case Strategist', description: 'Synthesizes multi-agent insights into strategy', status: 'available' }
      ],
      capabilities: ['chat', 'streaming', 'multi-agent orchestration']
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Helper to get discovery context from Neo4j
const getDiscoveryContext = async (query: string, uid: string) => {
  const session = getSession();
  try {
    const keywordPrompt = `Extract 1-3 key entities (people, organizations, locations) or concepts from this query: "${query}". Return ONLY a comma-separated list of names or terms.`;
    const keywordResult = await geminiModel.generateContent({
      model: 'gemini-2.0-flash-exp',
      contents: keywordPrompt
    });
    
    const keywords = (keywordResult.text || '').split(',').map(k => k.trim()).filter(k => k);
    
    if (keywords.length === 0) return "No specific entities identified in query.";

    let context = "Discovery Context (Knowledge Graph):\n";
    let foundAny = false;

    for (const keyword of keywords) {
      // Search Neo4j for nodes matching the keyword and ownerId
      const result = await session.run(
        `MATCH (n)
         WHERE (toLower(n.name) CONTAINS toLower($keyword) 
            OR toLower(n.description) CONTAINS toLower($keyword) 
            OR toLower(n.summary) CONTAINS toLower($keyword)
            OR toLower(n.code) CONTAINS toLower($keyword)
            OR toLower(n.source) CONTAINS toLower($keyword))
            AND (n.ownerId = $uid OR n.ownerId IS NULL)
         OPTIONAL MATCH (n)-[r]-(m)
         WHERE (m.ownerId = $uid OR m.ownerId IS NULL)
         RETURN n, type(r) as relType, m
         LIMIT 5`,
        { keyword, uid }
      );

      if (result.records.length > 0) {
        foundAny = true;
        context += `Found connections for "${keyword}":\n`;
        result.records.forEach(record => {
          const n = record.get('n').properties;
          const relType = record.get('relType');
          const m = record.get('m')?.properties;
          
          if (m) {
            context += `- ${n.name || n.description || 'Node'} [${relType}] ${m.name || m.description || 'Node'}\n`;
          } else {
            context += `- ${n.name || n.description || 'Node'}\n`;
          }
        });
      }
    }
    
    if (!foundAny) {
      return `No entities found in the knowledge graph matching: ${keywords.join(', ')}`;
    }
    
    return context;
  } catch (err) {
    console.error("Discovery Agent Error:", err);
    return "Discovery Agent encountered an error accessing the knowledge graph.";
  } finally {
    await session.close();
  }
};

// Helper to get legal research context
const getLegalContext = async (query: string) => {
  try {
    const prompt = `
      You are a Legal Research Agent.
      Based on the query: "${query}", use Google Search to find relevant statutes, regulations, or recent case law.
      Identify the relevant jurisdiction (State/Federal) and provide a brief summary of the law with citations.
    `;
    const result = await geminiModel.generateContent({
      model: 'gemini-2.0-flash-exp',
      contents: prompt,
      config: { tools: [{ googleSearch: {} }] }
    });
    return "Legal Research Context:\n" + (result.text || "No relevant law found.");
  } catch (err) {
    console.error("Legal Research Agent Error:", err);
    return "Legal Research Agent encountered an error.";
  }
};

router.post('/chat', async (req: any, res) => {
  const { message, entities } = req.body;
  const uid = 'local-user';
  if (!message) return res.status(400).json({ error: 'Message is required' });

  // Stream setup
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendUpdate = (agent: string, status: string, data?: string) => {
    res.write(`data: ${JSON.stringify({ agent, status, data })}\n\n`);
  };

  try {
    // 1. Discovery Agent
    sendUpdate('Discovery Agent', 'thinking', 'Querying Knowledge Graph...');
    const discoveryContext = await getDiscoveryContext(message, uid);
    sendUpdate('Discovery Agent', 'complete', discoveryContext);

    // 2. Legal Research Agent
    sendUpdate('Legal Research Agent', 'thinking', 'Searching general law & statutes...');
    const legalContext = await getLegalContext(message);
    sendUpdate('Legal Research Agent', 'complete', legalContext);

    // 2b. Jurisdiction Specialist (Generalize from LA to any US Court)
    sendUpdate('Jurisdiction Specialist', 'thinking', 'Identifying jurisdiction and local rules...');
    
    const jurisdictionPrompt = `
      Based on the user query: "${message}", identify the specific court jurisdiction (State, County, and specific Court if possible).
      Then, find specific local rules, forms, or procedures for that jurisdiction.
      If no jurisdiction is specified, default to searching for general California procedures but mention that the user should specify their county.
      Provide direct links to official court websites if found.
    `;
    
    const jurisdictionResult = await geminiModel.generateContent({
      model: 'gemini-2.0-flash-exp',
      contents: jurisdictionPrompt,
      config: { tools: [{ googleSearch: {} }] }
    });
    
    const jurisdictionContext = jurisdictionResult.text || "No specific jurisdictional rules found.";
    sendUpdate('Jurisdiction Specialist', 'complete', jurisdictionContext);

    // Asynchronously ingest structured data from the jurisdictional research into Neo4j and Firestore
    (async () => {
      const session = getSession();
      try {
        const extractionPrompt = `
          Extract structured information from this court research text:
          "${jurisdictionContext}"
          
          Identify:
          1. Jurisdiction (State, County, Court Name)
          2. Court Rules (name, description)
          3. Court Forms (name, code, link)
          4. Upcoming Deadlines or Dates mentioned
          
          Return as JSON:
          {
            "jurisdiction": {"state": "string", "county": "string", "court": "string"},
            "rules": [{"name": "string", "description": "string"}],
            "forms": [{"name": "string", "code": "string", "link": "string"}],
            "dates": [{"description": "string", "date": "YYYY-MM-DD"}]
          }
        `;
        const extractionResult = await geminiModel.generateContent({
          model: 'gemini-2.0-flash-exp',
          contents: extractionPrompt,
          config: { responseMimeType: 'application/json' }
        });
        
        const data = JSON.parse(extractionResult.text || '{}');
        const source = data.jurisdiction ? `${data.jurisdiction.court || ''} (${data.jurisdiction.county || ''}, ${data.jurisdiction.state || ''})` : "Unknown Court";
        
        // Push to Neo4j
        for (const rule of (data.rules || [])) {
          await session.run(
            `MERGE (r:CourtRule {name: $name, ownerId: $uid}) SET r.description = $description, r.source = $source`,
            { name: rule.name, description: rule.description, source, uid }
          );
        }
        for (const form of (data.forms || [])) {
          await session.run(
            `MERGE (f:CourtForm {code: $code, ownerId: $uid}) SET f.name = $name, f.link = $link, f.source = $source`,
            { code: form.code, name: form.name, link: form.link, source, uid }
          );
          // Also push to SQLite as an Entity for the Graph view
          const stmtEntity = db.prepare(`
            INSERT INTO entities (name, type, ownerId, fileId, source, link)
            VALUES (?, ?, ?, ?, ?, ?)
          `);
          stmtEntity.run(
            `${form.code}: ${form.name}`,
            'COURT_FORM',
            uid,
            'COURT_RESOURCE',
            source,
            form.link
          );
        }
        for (const date of (data.dates || [])) {
          await session.run(
            `MERGE (e:Event {description: $description, ownerId: $uid}) SET e.date = $date, e.type = "COURT_DEADLINE", e.source = $source`,
            { description: date.description, date: date.date, source, uid }
          );
          // Also push to SQLite for the Timeline view
          const stmtEvent = db.prepare(`
            INSERT INTO events (date, description, ownerId, fileId, type)
            VALUES (?, ?, ?, ?, ?)
          `);
          stmtEvent.run(
            date.date,
            `[${source}] ${date.description}`,
            uid,
            'COURT_RESOURCE',
            'COURT_DEADLINE'
          );
        }
      } catch (err) {
        console.error("Jurisdiction Ingestion Error:", err);
      } finally {
        await session.close();
      }
    })();

    // 3. Case Strategist Agent (Synthesizer)
    sendUpdate('Case Strategist', 'thinking', 'Synthesizing strategy...');
    
    const strategistPrompt = `
      You are the Lead Case Strategist for a legal case.
      The user asked: "${message}"
      
      Here is the information gathered by your team:
      
      --- DISCOVERY AGENT (Knowledge Graph) ---
      ${discoveryContext}
      
      --- LEGAL RESEARCH AGENT (Statutes & Case Law) ---
      ${legalContext}

      --- JURISDICTION SPECIALIST (Local Rules & Procedures) ---
      ${jurisdictionContext}
      
      Based on this information, provide a comprehensive, strategic answer to the user.
      Format your response in Markdown. Be professional, analytical, and actionable.
    `;

    const stream = await geminiModel.generateContentStream({
      model: 'gemini-2.0-flash-exp',
      contents: strategistPrompt
    });

    for await (const chunk of stream) {
      if (chunk.text) {
        sendUpdate('Case Strategist', 'streaming', chunk.text);
      }
    }
    
    sendUpdate('Case Strategist', 'complete');
    res.end();

  } catch (error: any) {
    console.error('Multi-agent error:', error);
    sendUpdate('System', 'error', error.message || 'An error occurred during multi-agent processing.');
    res.end();
  }
});

export default router;
