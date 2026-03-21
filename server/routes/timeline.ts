import express from 'express';
import db from '../services/db.js';
import { getSession } from '../services/neo4j.js';
import { generateTimelineSuggestions } from '../services/synthesizer/timeline-generation.js';

const router = express.Router();

interface TimelineEvent {
  id: string;
  timestamp: string;
  description: string;
  eventType: 'factual' | 'procedural' | 'legal';
  topics: string[];
  legalTheories: string[];
  parties: string[];
  citations: any[];
  source: 'sqlite' | 'neo4j';
}

// GET /api/timeline
// Fetch all events for timeline generation
router.get('/', async (req: any, res) => {
  const { caseId, ownerId = 'local-user' } = req.query;
  
  console.log('[Timeline API] Fetching events for owner:', ownerId, 'case:', caseId || 'all');
  
  try {
    const events: TimelineEvent[] = [];
    
    // Fetch from SQLite first
    const stmt = db.prepare(`
      SELECT e.*, 
             GROUP_CONCAT(DISTINCT t.name) as topics,
             GROUP_CONCAT(DISTINCT lt.name) as legalTheories,
             GROUP_CONCAT(DISTINCT p.name) as parties
      FROM events e
      LEFT JOIN event_topics et ON e.id = et.event_id
      LEFT JOIN topics t ON et.topic_id = t.id
      LEFT JOIN event_legal_theories elt ON e.id = elt.event_id
      LEFT JOIN legal_theories lt ON elt.theory_id = lt.id
      LEFT JOIN event_parties ep ON e.id = ep.event_id
      LEFT JOIN parties p ON ep.party_id = p.id
      WHERE e.ownerId = ? ${caseId ? 'AND e.caseId = ?' : ''}
      GROUP BY e.id
      ORDER BY e.date ASC
    `);
    
    const sqliteEvents = caseId 
      ? stmt.all(ownerId, caseId)
      : stmt.all(ownerId);
    
    console.log('[Timeline API] Found', sqliteEvents.length, 'events in SQLite');
    
    // Prepare citation query
    const citationStmt = db.prepare(`
      SELECT document_id, document_name, document_type, page_number
      FROM event_citations
      WHERE event_id = ?
    `);
    
    for (const event of sqliteEvents) {
      const citations = citationStmt.all(event.id).map((c: any) => ({
        documentId: c.document_id,
        name: c.document_name,
        type: c.document_type,
        pageNumber: c.page_number
      }));
      
      events.push({
        id: event.id,
        timestamp: event.date,
        description: event.description,
        eventType: event.type || 'factual',
        topics: event.topics ? event.topics.split(',') : [],
        legalTheories: event.legalTheories ? event.legalTheories.split(',') : [],
        parties: event.parties ? event.parties.split(',') : [],
        citations,
        source: 'sqlite',
        fileId: event.fileId
      });
    }
    
    // Also fetch from Neo4j if available
    try {
      const session = getSession();
      if (session) {
        const neo4jResult = await session.run(`
          MATCH (e:Event {ownerId: $ownerId})
          ${caseId ? 'WHERE e.caseId = $caseId' : ''}
          OPTIONAL MATCH (e)-[:HAS_CITATION]->(c:Document)
          OPTIONAL MATCH (e)-[:RELATED_TO_TOPIC]->(t:Topic)
          OPTIONAL MATCH (e)-[:SUPPORTS]->(lt:LegalClaim)
          
          RETURN e, 
                 collect(DISTINCT c) as citations,
                 collect(DISTINCT t) as topics,
                 collect(DISTINCT lt) as legalTheories
          ORDER BY e.timestamp ASC
        `, { ownerId, caseId });
        
        for (const record of neo4jResult.records) {
          const node = record.get('e');
          const properties = node.properties;
          
          events.push({
            id: properties.elementId || `neo4j-${properties.id}`,
            timestamp: properties.timestamp || properties.date,
            description: properties.description,
            eventType: properties.eventType || 'factual',
            topics: record.get('topics').map((t: any) => t.properties.name),
            legalTheories: record.get('legalTheories').map((lc: any) => lc.properties.name),
            parties: properties.parties || [],
            citations: record.get('citations').map((c: any) => ({
              documentId: c.elementId,
              name: c.properties.name,
              type: c.properties.documentType
            })),
            source: 'neo4j'
          });
        }
        
        await session.close();
      }
    } catch (neo4jError) {
      console.warn('[Timeline] Neo4j not available, using SQLite only:', neo4jError);
    }
    
    // Sort by timestamp and remove duplicates
    const uniqueEvents = events
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
      .filter((event, index, self) => 
        index === self.findIndex(e => e.id === event.id)
      );
    
    res.json({
      success: true,
      count: uniqueEvents.length,
      events: uniqueEvents
    });
    
  } catch (error: any) {
    console.error('[Timeline] Error fetching events:', error.message);
    res.status(500).json({ error: error.message || 'Failed to fetch timeline events' });
  }
});

// GET /api/timeline/suggested
// Generate suggested timeline views based on topics/legal theories
router.get('/suggested', async (req: any, res) => {
  const { caseId, ownerId = 'local-user' } = req.query;
  
  console.log('[Timeline API] Fetching suggestions for owner:', ownerId, 'case:', caseId || 'all');
  
  try {
    // First, try to get pre-generated suggestions from database
    const storedSuggestions = db.prepare(`
      SELECT * FROM timeline_suggestions
      WHERE ownerId = ? ${caseId ? 'AND caseId = ?' : ''}
      ORDER BY confidence DESC, eventCount DESC
      LIMIT 10
    `).all(ownerId, ...(caseId ? [caseId] : [])) as any[];

    console.log('[Timeline API] Found', storedSuggestions.length, 'stored suggestions');

    if (storedSuggestions.length > 0) {
      // Convert to TimelineSuggestion format
      const suggestions = storedSuggestions.map(s => ({
        id: s.id,
        name: s.name,
        description: s.description,
        eventCount: s.eventCount,
        filterType: s.filterType,
        filterValue: s.filterValue || undefined,
        confidence: s.confidence
      }));

      console.log(`[Timeline API] Returning ${suggestions.length} stored suggestions`);
      
      return res.json({
        success: true,
        suggestions,
        source: 'stored'
      });
    }

    // If no stored suggestions, generate on-the-fly
    console.log('[Timeline API] No stored suggestions, generating...');
    const generatedSuggestions = await generateTimelineSuggestions(ownerId, caseId);
    
    console.log('[Timeline API] Generated', generatedSuggestions.length, 'suggestions');
    
    res.json({
      success: true,
      suggestions: generatedSuggestions,
      source: 'generated'
    });
    
  } catch (error: any) {
    console.error('[Timeline] Error generating suggestions:', error.message);
    res.status(500).json({ error: error.message || 'Failed to generate suggestions' });
  }
});

// GET /api/timeline/filter
// Filter events by topic, legal theory, party, or date range
router.get('/filter', async (req: any, res) => {
  const { 
    caseId, 
    ownerId = 'local-user',
    topic,
    legalTheory,
    party,
    eventType,
    startDate,
    endDate
  } = req.query;
  
  try {
    let whereClauses = ['ownerId = ?'];
    const params: any[] = [ownerId];
    
    if (caseId) {
      whereClauses.push('e.caseId = ?');
      params.push(caseId);
    }
    
    if (eventType) {
      whereClauses.push('e.type = ?');
      params.push(eventType);
    }
    
    if (startDate) {
      whereClauses.push('e.date >= ?');
      params.push(startDate);
    }
    
    if (endDate) {
      whereClauses.push('e.date <= ?');
      params.push(endDate);
    }
    
    let query = `
      SELECT DISTINCT e.*
      FROM events e
    `;
    
    // Add joins if filtering by topic, legal theory, or party
    if (topic) {
      query += `
        JOIN event_topics et ON e.id = et.event_id
        JOIN topics t ON et.topic_id = t.id
      `;
      whereClauses.push('t.name = ?');
      params.push(topic);
    }
    
    if (legalTheory) {
      query += `
        ${topic ? '' : 'JOIN event_legal_theories elt ON e.id = elt.event_id'}
        JOIN legal_theories lt ON elt.theory_id = lt.id
      `;
      whereClauses.push('lt.name = ?');
      params.push(legalTheory);
    }
    
    if (party) {
      query += `
        ${(topic || legalTheory) ? '' : 'JOIN event_parties ep ON e.id = ep.event_id'}
        JOIN parties p ON ep.party_id = p.id
      `;
      whereClauses.push('p.name = ?');
      params.push(party);
    }
    
    query += ` WHERE ${whereClauses.join(' AND ')}`;
    query += ' ORDER BY e.date ASC';
    
    const stmt = db.prepare(query);
    const events = stmt.all(...params);
    
    res.json({
      success: true,
      count: events.length,
      events
    });
    
  } catch (error: any) {
    console.error('[Timeline] Error filtering events:', error.message);
    res.status(500).json({ error: error.message || 'Failed to filter events' });
  }
});

// POST /api/timeline/generate-suggestions
// Trigger on-demand timeline suggestion generation
router.post('/generate-suggestions', async (req: any, res) => {
  const { caseId, ownerId = 'local-user' } = req.body;
  
  try {
    console.log('[Timeline API] Generating suggestions on-demand...');
    const suggestions = await generateTimelineSuggestions(ownerId, caseId);
    
    res.json({
      success: true,
      suggestions,
      message: `Generated ${suggestions.length} timeline suggestions`
    });
    
  } catch (error: any) {
    console.error('[Timeline] Error generating suggestions:', error.message);
    res.status(500).json({ error: error.message || 'Failed to generate suggestions' });
  }
});

export default router;
