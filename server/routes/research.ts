import express from 'express';
import * as cheerio from 'cheerio';
import { geminiModel } from '../services/gemini.js';
import { getSession } from '../services/neo4j.js';
import { analyzeDocument } from '../services/llm.js';
import db from '../services/db.js';

const router = express.Router();

// Helper to calculate relevance score based on keyword matching
const calculateRelevance = (text: string, query: string): number => {
  const queryTerms = query.toLowerCase().split(' ');
  const textLower = text.toLowerCase();
  let matches = 0;
  queryTerms.forEach(term => {
    if (textLower.includes(term)) matches++;
  });
  return Math.min(Math.round((matches / queryTerms.length) * 100), 100);
};

// LLM Query Refinement
const refineQueryWithLLM = async (query: string): Promise<string> => {
  try {
    const prompt = `
      You are an expert legal researcher. The user wants to search for: "${query}".
      Refine this query into a highly effective boolean search string or a set of precise keywords optimized for a legal database like CourtListener.
      Return ONLY the refined search string, nothing else. Do not use quotes around the output unless they are part of the boolean query.
    `;
    const result = await geminiModel.generateContent({
      model: 'gemini-3.1-flash-lite-preview',
      contents: prompt,
    });
    const refined = result.text.trim();
    console.log(`Original query: "${query}" -> Refined query: "${refined}"`);
    return refined || query;
  } catch (error) {
    console.error('Error refining query with LLM:', error);
    return query; // Fallback to original
  }
};

// Real CourtListener API implementation
const searchCourtListener = async (query: string) => {
  const apiKey = process.env.COURT_LISTENER_API_KEY;
  
  if (!apiKey) {
    console.warn('COURT_LISTENER_API_KEY is not set. Returning empty results for CourtListener.');
    return [];
  }

  try {
    const params = new URLSearchParams({
      q: query,
      type: 'o', // Opinions
      order_by: 'score desc',
      stat_Precedential: 'on',
      jurisdiction: 'cal', // California jurisdictions
    });

    const response = await fetch(`https://www.courtlistener.com/api/rest/v3/search/?${params}`, {
      headers: {
        'Authorization': `Token ${apiKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      console.error(`CourtListener API error: ${response.status} ${response.statusText}`);
      return [];
    }

    const data = await response.json();
    
    return (data.results || []).map((item: any) => ({
      id: `cl-${item.id}`,
      caseName: item.caseName || item.caseNameShort || 'Unknown Case',
      citation: item.citation ? item.citation.join(', ') : 'No citation',
      court: item.court || 'Unknown Court',
      dateFiled: item.dateFiled || 'Unknown Date',
      summary: item.snippet || item.caseName || 'No summary available',
      source: 'CourtListener',
      relevance: calculateRelevance(item.snippet || '', query), // Use local relevance or API score if available
      webViewLink: `https://www.courtlistener.com${item.absolute_url}`,
    }));
  } catch (error) {
    console.error('Error fetching from CourtListener:', error);
    return [];
  }
};

// Scraper for Leginfo (California Legislature)
const scrapeLeginfoCode = async (code: string) => {
  console.log(`Scraping Leginfo for code: ${code}`);
  try {
    // Fetch TOC for the code
    const url = `https://leginfo.legislature.ca.gov/faces/codes_displayTOC.xhtml?lawCode=${code}`;
    const response = await fetch(url);
    const html = await response.text();
    const $ = cheerio.load(html);
    
    // Extract sections from TOC (simplified for demo)
    // In a real implementation, we would traverse the TOC structure deeply
    const sections: any[] = [];
    $('a[href*="displaySection"]').each((i, el) => {
      if (i < 5) { // Limit to 5 sections for demo performance
        const href = $(el).attr('href');
        const sectionNum = $(el).text().trim();
        if (href) {
          sections.push({
            code,
            sectionNum,
            url: `https://leginfo.legislature.ca.gov${href}`
          });
        }
      }
    });

    // Fetch content for each section
    const scrapedData = [];
    for (const section of sections) {
      try {
        const secRes = await fetch(section.url);
        const secHtml = await secRes.text();
        const $sec = cheerio.load(secHtml);
        const text = $sec('#content_box').text().trim(); // Adjust selector based on actual site structure
        
        scrapedData.push({
          ...section,
          text: text.substring(0, 500) + '...' // Truncate for storage demo
        });
      } catch (err) {
        console.error(`Failed to scrape section ${section.sectionNum}`, err);
      }
    }
    
    return scrapedData;
  } catch (error) {
    console.error(`Error scraping Leginfo code ${code}:`, error);
    return [];
  }
};

const searchLeginfo = async (query: string) => {
  const prompt = `
    Find real California statutes or codes relevant to the search query: "${query}".
    You must use the Google Search tool to find actual, current California law from leginfo.legislature.ca.gov.
    Format as JSON array with fields: caseName (e.g., "Fam. Code § 3044"), citation (same as name), court (e.g., "California Legislature"), dateFiled (e.g., "2023-01-01" or current year), summary (brief description of the law), webViewLink (the actual leginfo.legislature.ca.gov URL).
    Only return real laws. Do not invent any.
  `;
  
  try {
    const result = await geminiModel.generateContent({
      model: 'gemini-3.1-flash-lite-preview',
      contents: prompt,
      config: { 
        responseMimeType: 'application/json',
        tools: [{ googleSearch: {} }]
      }
    });
    
    const data = JSON.parse(result.text || '[]');
    return data.map((item: any, index: number) => ({
      id: `li-${Date.now()}-${index}`,
      source: 'Leginfo',
      relevance: calculateRelevance(item.summary + item.caseName, query),
      ...item
    }));
  } catch (error) {
    console.error('Error fetching real Leginfo data via grounding:', error);
    return [];
  }
};

// Scraper for Bench Guides (California Courts)
const searchBenchGuides = async (query: string) => {
  const prompt = `
    Find real California Judges Benchguides relevant to the search query: "${query}".
    You must use the Google Search tool to find actual, current California Judges Benchguides from courts.ca.gov or similar official sources.
    Format as JSON array with fields: caseName (e.g., "Benchguide 100: Juvenile Dependency"), citation (same as name), court (e.g., "CJER"), dateFiled (e.g., "2023-01-01" or current year), summary (brief description of the guide), webViewLink (the actual PDF or page URL).
    Only return real guides. Do not invent any.
  `;
  
  try {
    const result = await geminiModel.generateContent({
      model: 'gemini-3.1-flash-lite-preview',
      contents: prompt,
      config: { 
        responseMimeType: 'application/json',
        tools: [{ googleSearch: {} }]
      }
    });
    
    const data = JSON.parse(result.text || '[]');
    return data.map((item: any, index: number) => ({
      id: `bg-${Date.now()}-${index}`,
      source: 'Bench Guides',
      relevance: calculateRelevance(item.summary + item.caseName, query),
      ...item
    }));
  } catch (error) {
    console.error('Error fetching real Bench Guides data via grounding:', error);
    return [];
  }
};

// Scraper for JudyRecords
const searchJudyRecords = async (query: string) => {
  const prompt = `
    Find real court records or dockets relevant to the search query: "${query}".
    You must use the Google Search tool to find actual records from judyrecords.com.
    Format as JSON array with fields: caseName (e.g., "Smith v. Jones"), citation (docket number if available), court (e.g., "Los Angeles Superior Court"), dateFiled (e.g., "2023-01-01"), summary (brief description of the record), webViewLink (the actual judyrecords.com URL).
    Only return real records. Do not invent any.
  `;
  
  try {
    const result = await geminiModel.generateContent({
      model: 'gemini-3.1-flash-lite-preview',
      contents: prompt,
      config: { 
        responseMimeType: 'application/json',
        tools: [{ googleSearch: {} }]
      }
    });
    
    const data = JSON.parse(result.text || '[]');
    return data.map((item: any, index: number) => ({
      id: `jr-${Date.now()}-${index}`,
      source: 'JudyRecords',
      relevance: calculateRelevance(item.summary + item.caseName, query),
      ...item
    }));
  } catch (error) {
    console.error('Error fetching real JudyRecords data via grounding:', error);
    return [];
  }
};

router.post('/search', async (req: any, res) => {
  const { query, caseId } = req.body;
  
  if (!query) {
    return res.status(400).json({ error: 'Query is required' });
  }

  try {
    // 1. Refine the query using LLM
    const refinedQuery = await refineQueryWithLLM(query);

    // 2. Fetch from real sources
    const [courtListenerResults, leginfoResults, benchGuideResults, judyRecordsResults] = await Promise.all([
      searchCourtListener(refinedQuery),
      searchLeginfo(refinedQuery),
      searchBenchGuides(refinedQuery),
      searchJudyRecords(refinedQuery)
    ]);

    const allResults = [...courtListenerResults, ...leginfoResults, ...benchGuideResults, ...judyRecordsResults].sort((a, b) => b.relevance - a.relevance);
    
    // 3. Async ingestion to Graph & SQLite
    (async () => {
      const session = getSession();
      try {
        // Fetch user LLM settings for extraction
        const userSettingsDoc = db.prepare('SELECT * FROM settings WHERE uid = ?').get('local-user') as any;
        const userSettings = userSettingsDoc || {};

        for (const result of allResults) {
          // A. Save to Neo4j (Basic Nodes)
          if (result.source === 'CourtListener') {
            await session.run(
              `MERGE (c:CaseLaw {id: $id})
               SET c.name = $name, c.citation = $citation, c.summary = $summary, c.dateFiled = $dateFiled, c.url = $url, c.ownerId = $uid
               MERGE (q:LegalTheory {name: $query, ownerId: $uid})
               MERGE (q)-[:SUPPORTED_BY]->(c)`,
              { 
                id: result.id, 
                name: result.caseName, 
                citation: result.citation, 
                summary: result.summary,
                dateFiled: result.dateFiled,
                url: result.webViewLink,
                query: refinedQuery,
                uid: 'local-user'
              }
            );
          } else {
            await session.run(
              `MERGE (s:Statute {id: $id})
               SET s.name = $name, s.citation = $citation, s.summary = $summary, s.url = $url, s.ownerId = $uid
               MERGE (q:LegalTheory {name: $query, ownerId: $uid})
               MERGE (q)-[:SUPPORTED_BY]->(s)`,
              { 
                id: result.id, 
                name: result.caseName, 
                citation: result.citation, 
                summary: result.summary,
                url: result.webViewLink,
                query: refinedQuery,
                uid: 'local-user'
              }
            );
          }

          // B. Deep Extraction via LLM (if it has a summary/text)
          if (result.summary && result.summary.length > 50 && caseId) {
            try {
              console.log(`Extracting graph entities from research result: ${result.caseName}`);
              const extraction = await analyzeDocument(
                Buffer.from(result.summary),
                'text/plain',
                result.caseName,
                userSettings
              );

              // Save extracted entities to SQLite
              const stmtEntity = db.prepare(`
                INSERT INTO entities (name, type, description, properties, fileId, ownerId, caseId, source, link)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
              `);
              for (const e of extraction.entities) {
                stmtEntity.run(e.name, e.type, e.description || null, e.properties ? JSON.stringify(e.properties) : null, result.id, 'local-user', caseId, result.source, result.webViewLink);
              }

              // Save extracted relationships to SQLite
              if (extraction.relationships && extraction.relationships.length > 0) {
                const stmtRel = db.prepare(`
                  INSERT INTO relationships (sourceEntity, targetEntity, type, description, fileId, ownerId, caseId)
                  VALUES (?, ?, ?, ?, ?, ?, ?)
                `);
                for (const r of extraction.relationships) {
                  stmtRel.run(r.source, r.target, r.type, r.description || null, result.id, 'local-user', caseId);
                }
              }

              // Link extracted entities in Neo4j
              for (const entity of extraction.entities) {
                await session.run(
                  `MERGE (ent:Entity {name: $name, ownerId: $uid})
                   SET ent.type = $type, ent.description = $description
                   MERGE (src {id: $sourceId}) // Can be CaseLaw or Statute
                   MERGE (src)-[:MENTIONS]->(ent)`,
                  { 
                    name: entity.name, 
                    type: entity.type || 'UNKNOWN', 
                    description: entity.description || '',
                    sourceId: result.id, 
                    uid: 'local-user' 
                  }
                );
              }
            } catch (extractErr) {
              console.warn(`Failed to extract entities from research result ${result.id}:`, extractErr);
            }
          }
        }
      } catch (err) {
        console.error('Neo4j search ingestion error:', err);
      } finally {
        await session.close();
      }
    })();

    res.json({ results: allResults, refinedQuery });
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: 'Failed to perform legal research' });
  }
});

router.post('/scrape-leginfo', async (req: any, res) => {
  const { codes } = req.body; // e.g., ['FAM', 'CIV']
  
  if (!codes || !Array.isArray(codes)) {
    return res.status(400).json({ error: 'Codes array is required' });
  }

  try {
    const results = [];
    for (const code of codes) {
      const data = await scrapeLeginfoCode(code);
      results.push(...data);
    }

    // Push scraped data to Neo4j asynchronously
    (async () => {
      const session = getSession();
      try {
        for (const item of results) {
          await session.run(
            `MERGE (s:Statute {id: $id})
             SET s.code = $code, s.sectionNum = $sectionNum, s.text = $text, s.url = $url, s.ownerId = $uid`,
            { 
              id: `${item.code}-${item.sectionNum}`,
              code: item.code,
              sectionNum: item.sectionNum,
              text: item.text,
              url: item.url,
              uid: 'local-user'
            }
          );
        }
      } catch (err) {
        console.error('Neo4j scrape ingestion error:', err);
      } finally {
        await session.close();
      }
    })();

    res.json({ message: 'Scraping completed', count: results.length, data: results });
  } catch (error) {
    console.error('Scraping error:', error);
    res.status(500).json({ error: 'Failed to scrape Leginfo' });
  }
});

export default router;
