/**
 * Timeline Generation Agent - Enhanced Synthesizer Logic
 * Analyzes document events and generates intelligent timeline suggestions
 * Clusters events by topic, legal theory, and temporal density
 */

import db from '../db.js';
import { getSession } from '../neo4j.js';

export interface TimelineSuggestion {
  id: string;
  name: string;
  description: string;
  eventCount: number;
  filterType: 'all' | 'topic' | 'legalTheory' | 'party' | 'eventType' | 'temporal';
  filterValue?: string;
  confidence: number;
  timeRange?: {
    start: string;
    end: string;
  };
}

export interface EventCluster {
  id: string;
  events: any[];
  dominantTopic?: string;
  dominantLegalTheory?: string;
  timeSpan: {
    start: string;
    end: string;
  };
  density: number; // events per day
}

interface TemporalPattern {
  type: 'burst' | 'gap' | 'steady';
  startDate: string;
  endDate: string;
  eventCount: number;
  significance: number;
}

/**
 * Analyze events and generate suggested timeline views
 */
export async function generateTimelineSuggestions(
  ownerId: string = 'local-user',
  caseId?: string
): Promise<TimelineSuggestion[]> {
  console.log('[TimelineAgent] Generating timeline suggestions...');

  const suggestions: TimelineSuggestion[] = [];

  try {
    // Get all events with metadata
    const events = await fetchEventsWithMetadata(ownerId, caseId);
    
    if (events.length === 0) {
      console.log('[TimelineAgent] No events found for timeline generation');
      return [];
    }

    // Always include "Case Overview"
    const timeRange = getTimeRange(events);
    suggestions.push({
      id: 'overview',
      name: 'Case Overview',
      description: `All ${events.length} major events chronologically`,
      eventCount: events.length,
      filterType: 'all',
      confidence: 1.0,
      timeRange
    });

    // Generate event type-based timelines
    const eventTypeGroups = groupByEventType(events);
    for (const [eventType, typeEvents] of Object.entries(eventTypeGroups)) {
      if (typeEvents.length >= 2) { // Only suggest if 2+ events
        suggestions.push({
          id: `type-${eventType}`,
          name: getEventTypeName(eventType),
          description: `${typeEvents.length} ${getEventTypeName(eventType).toLowerCase()} events`,
          eventCount: typeEvents.length,
          filterType: 'eventType',
          filterValue: eventType,
          confidence: 0.85,
          timeRange: getTimeRange(typeEvents)
        });
      }
    }

    // Generate legal theory-based timelines
    const legalTheoryGroups = groupByLegalTheory(events);
    for (const [theory, theoryEvents] of Object.entries(legalTheoryGroups)) {
      if (theoryEvents.length >= 2) {
        suggestions.push({
          id: `theory-${normalizeId(theory)}`,
          name: theory,
          description: `Events relevant to ${theory.toLowerCase()}`,
          eventCount: theoryEvents.length,
          filterType: 'legalTheory',
          filterValue: theory,
          confidence: 0.9,
          timeRange: getTimeRange(theoryEvents)
        });
      }
    }

    // Generate topic-based timelines
    const topicGroups = groupByTopic(events);
    for (const [topic, topicEvents] of Object.entries(topicGroups)) {
      if (topicEvents.length >= 2) {
        suggestions.push({
          id: `topic-${normalizeId(topic)}`,
          name: topic,
          description: `Events related to ${topic.toLowerCase()}`,
          eventCount: topicEvents.length,
          filterType: 'topic',
          filterValue: topic,
          confidence: 0.8,
          timeRange: getTimeRange(topicEvents)
        });
      }
    }

    // Detect temporal clusters (bursts of activity)
    const temporalClusters = detectTemporalClusters(events);
    for (const cluster of temporalClusters) {
      if (cluster.events.length >= 3 && cluster.density > 0.5) { // 3+ events, >0.5/day
        const clusterName = generateClusterName(cluster);
        suggestions.push({
          id: `cluster-${normalizeId(clusterName)}`,
          name: clusterName,
          description: `Intense activity period: ${cluster.events.length} events over ${getDaysBetween(cluster.timeRange.start, cluster.timeRange.end)} days`,
          eventCount: cluster.events.length,
          filterType: 'temporal',
          filterValue: cluster.id,
          confidence: 0.75,
          timeRange: cluster.timeSpan
        });
      }
    }

    // Generate party-based timelines
    const partyGroups = groupByParty(events);
    for (const [party, partyEvents] of Object.entries(partyGroups)) {
      if (partyEvents.length >= 2) {
        suggestions.push({
          id: `party-${normalizeId(party)}`,
          name: party,
          description: `Events involving ${party}`,
          eventCount: partyEvents.length,
          filterType: 'party',
          filterValue: party,
          confidence: 0.7,
          timeRange: getTimeRange(partyEvents)
        });
      }
    }

    // Sort by confidence and event count
    suggestions.sort((a, b) => {
      if (b.confidence !== a.confidence) {
        return b.confidence - a.confidence;
      }
      return b.eventCount - a.eventCount;
    });

    // Limit to top 8 suggestions
    const limited = suggestions.slice(0, 8);

    console.log(`[TimelineAgent] Generated ${limited.length} timeline suggestions`);
    return limited;

  } catch (error: any) {
    console.error('[TimelineAgent] Error generating suggestions:', error.message);
    return [];
  }
}

/**
 * Extract events from uploaded documents and enhance with context
 */
export async function extractAndEnhanceEvents(
  fileId: string,
  ownerId: string = 'local-user'
): Promise<any[]> {
  console.log(`[TimelineAgent] Extracting events from file ${fileId}...`);

  const enhancedEvents: any[] = [];

  try {
    // Get raw events from synthesis
    const rawEvents = await getRawEventsFromFile(fileId, ownerId);

    for (const event of rawEvents) {
      // Enhance each event with additional context
      const enhanced = await enhanceEventWithContext(event, ownerId);
      enhancedEvents.push(enhanced);
    }

    // Save enhanced events back to database
    await saveEnhancedEvents(enhancedEvents, fileId, ownerId);

    console.log(`[TimelineAgent] Extracted and enhanced ${enhancedEvents.length} events`);
    return enhancedEvents;

  } catch (error: any) {
    console.error('[TimelineAgent] Event extraction error:', error.message);
    return [];
  }
}

/**
 * Detect temporal patterns in event distribution
 */
export function detectTemporalPatterns(events: any[]): TemporalPattern[] {
  const patterns: TemporalPattern[] = [];
  
  if (events.length < 3) return patterns;

  // Sort events by date
  const sorted = [...events].sort((a, b) => 
    new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  // Calculate inter-event intervals
  const intervals: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const days = daysBetween(sorted[i-1].date, sorted[i].date);
    intervals.push(days);
  }

  if (intervals.length === 0) return patterns;

  const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  const stdDev = Math.sqrt(
    intervals.map(x => Math.pow(x - avgInterval, 2)).reduce((a, b) => a + b, 0) / intervals.length
  );

  // Detect bursts (intervals significantly shorter than average)
  let burstStart = 0;
  let inBurst = false;

  for (let i = 0; i < intervals.length; i++) {
    const isBurst = intervals[i] < (avgInterval - stdDev);
    
    if (isBurst && !inBurst) {
      burstStart = i;
      inBurst = true;
    } else if (!isBurst && inBurst) {
      // End of burst
      const burstEvents = sorted.slice(burstStart, i + 1);
      if (burstEvents.length >= 2) {
        patterns.push({
          type: 'burst',
          startDate: burstEvents[0].date,
          endDate: burstEvents[burstEvents.length - 1].date,
          eventCount: burstEvents.length,
          significance: (avgInterval - intervals[burstStart]) / avgInterval
        });
      }
      inBurst = false;
    }
  }

  // Detect gaps (intervals significantly longer than average)
  for (let i = 0; i < intervals.length; i++) {
    if (intervals[i] > (avgInterval + 2 * stdDev) && intervals[i] > 30) {
      patterns.push({
        type: 'gap',
        startDate: sorted[i].date,
        endDate: sorted[i + 1].date,
        eventCount: 0,
        significance: intervals[i] / avgInterval
      });
    }
  }

  return patterns;
}

/**
 * Cluster events by temporal density
 */
function detectTemporalClusters(events: any[]): EventCluster[] {
  if (events.length < 3) return [];

  const sorted = [...events].sort((a, b) => 
    new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  const clusters: EventCluster[] = [];
  let currentCluster: any[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const daysGap = daysBetween(sorted[i-1].date, sorted[i].date);
    
    if (daysGap <= 7) { // Events within 7 days belong to same cluster
      currentCluster.push(sorted[i]);
    } else {
      // Save current cluster if significant
      if (currentCluster.length >= 2) {
        const timeSpan = {
          start: currentCluster[0].date,
          end: currentCluster[currentCluster.length - 1].date
        };
        const totalDays = Math.max(1, daysBetween(timeSpan.start, timeSpan.end));
        
        clusters.push({
          id: `cluster-${clusters.length}`,
          events: [...currentCluster],
          timeSpan,
          density: currentCluster.length / totalDays
        });
      }
      currentCluster = [sorted[i]];
    }
  }

  // Don't forget the last cluster
  if (currentCluster.length >= 2) {
    const timeSpan = {
      start: currentCluster[0].date,
      end: currentCluster[currentCluster.length - 1].date
    };
    const totalDays = Math.max(1, daysBetween(timeSpan.start, timeSpan.end));
    
    clusters.push({
      id: `cluster-${clusters.length}`,
      events: [...currentCluster],
      timeSpan,
      density: currentCluster.length / totalDays
    });
  }

  return clusters;
}

/**
 * Enhance event with legal context and citations
 */
async function enhanceEventWithContext(event: any, ownerId: string): Promise<any> {
  const enhanced = { ...event };

  try {
    // Find related legal theories
    const relatedTheories = await findRelatedLegalTheories(event, ownerId);
    enhanced.legalTheories = relatedTheories;

    // Find related topics
    const relatedTopics = await findRelatedTopics(event, ownerId);
    enhanced.topics = relatedTopics;

    // Find involved parties
    const involvedParties = await findInvolvedParties(event, ownerId);
    enhanced.parties = involvedParties;

    // Extract citations from event description
    const citations = extractCitationsFromEvent(event.description);
    enhanced.citations = citations;

    // Determine event type based on keywords
    enhanced.eventType = classifyEventType(event.description);

  } catch (error) {
    console.error('[TimelineAgent] Event enhancement error:', error);
    enhanced.legalTheories = [];
    enhanced.topics = [];
    enhanced.parties = [];
    enhanced.citations = [];
    enhanced.eventType = 'factual';
  }

  return enhanced;
}

// Helper Functions

async function fetchEventsWithMetadata(ownerId: string, caseId?: string): Promise<any[]> {
  const session = getSession();
  
  try {
    // Try Neo4j first
    if (session) {
      const result = await session.run(`
        MATCH (e:Event {ownerId: $ownerId})
        ${caseId ? 'WHERE e.caseId = $caseId' : ''}
        OPTIONAL MATCH (e)-[:SUPPORTS]->(lt:LegalClaim)
        OPTIONAL MATCH (e)-[:RELATED_TO_TOPIC]->(t:Topic)
        OPTIONAL MATCH (e)-[:INVOLVES]->(p:Entity)
        OPTIONAL MATCH (e)-[:HAS_CITATION]->(c:Document)
        
        RETURN e, 
               collect(DISTINCT lt.name) as legalTheories,
               collect(DISTINCT t.name) as topics,
               collect(DISTINCT p.name) as parties,
               collect(DISTINCT c) as citations
        ORDER BY e.timestamp ASC
      `, { ownerId, caseId });

      return result.records.map(record => ({
        id: record.get('e').properties.elementId || record.get('e').properties.id,
        date: record.get('e').properties.timestamp || record.get('e').properties.date,
        description: record.get('e').properties.description,
        legalTheories: record.get('legalTheories').filter(Boolean),
        topics: record.get('topics').filter(Boolean),
        parties: record.get('parties').filter(Boolean),
        citations: record.get('citations').map((c: any) => c.properties),
        eventType: record.get('e').properties.eventType || 'factual'
      }));
    }

    // Fallback to SQLite
    let stmt;
    if (caseId) {
      stmt = db.prepare(`
        SELECT e.*, 
               GROUP_CONCAT(DISTINCT lt.name) as legalTheories,
               GROUP_CONCAT(DISTINCT t.name) as topics,
               GROUP_CONCAT(DISTINCT p.name) as parties
        FROM events e
        LEFT JOIN event_legal_theories elt ON e.id = elt.event_id
        LEFT JOIN legal_theories lt ON elt.theory_id = lt.id
        LEFT JOIN event_topics et ON e.id = et.topic_id
        LEFT JOIN topics t ON et.topic_id = t.id
        LEFT JOIN event_parties ep ON e.id = ep.event_id
        LEFT JOIN parties p ON ep.party_id = p.id
        WHERE e.ownerId = ? AND e.caseId = ?
        GROUP BY e.id
        ORDER BY e.date ASC
      `);
      return stmt.all(ownerId, caseId).map(row => ({
        ...row,
        legalTheories: row.legalTheories ? row.legalTheories.split(',').filter(Boolean) : [],
        topics: row.topics ? row.topics.split(',').filter(Boolean) : [],
        parties: row.parties ? row.parties.split(',').filter(Boolean) : [],
        eventType: row.type || 'factual'
      }));
    } else {
      stmt = db.prepare(`
        SELECT e.*, 
               GROUP_CONCAT(DISTINCT lt.name) as legalTheories,
               GROUP_CONCAT(DISTINCT t.name) as topics,
               GROUP_CONCAT(DISTINCT p.name) as parties
        FROM events e
        LEFT JOIN event_legal_theories elt ON e.id = elt.event_id
        LEFT JOIN legal_theories lt ON elt.theory_id = lt.id
        LEFT JOIN event_topics et ON e.id = et.topic_id
        LEFT JOIN topics t ON et.topic_id = t.id
        LEFT JOIN event_parties ep ON e.id = ep.event_id
        LEFT JOIN parties p ON ep.party_id = p.id
        WHERE e.ownerId = ?
        GROUP BY e.id
        ORDER BY e.date ASC
      `);
      return stmt.all(ownerId).map(row => ({
        ...row,
        legalTheories: row.legalTheories ? row.legalTheories.split(',').filter(Boolean) : [],
        topics: row.topics ? row.topics.split(',').filter(Boolean) : [],
        parties: row.parties ? row.parties.split(',').filter(Boolean) : [],
        eventType: row.type || 'factual'
      }));
    }
  } catch (error) {
    console.error('[TimelineAgent] Fetch error:', error);
    return [];
  } finally {
    if (session) await session.close();
  }
}

function groupByEventType(events: any[]): Record<string, any[]> {
  return events.reduce((acc, event) => {
    const type = event.eventType || 'factual';
    if (!acc[type]) acc[type] = [];
    acc[type].push(event);
    return acc;
  }, {} as Record<string, any[]>);
}

function groupByLegalTheory(events: any[]): Record<string, any[]> {
  return events.reduce((acc, event) => {
    for (const theory of (event.legalTheories || [])) {
      if (!acc[theory]) acc[theory] = [];
      acc[theory].push(event);
    }
    return acc;
  }, {} as Record<string, any[]>);
}

function groupByTopic(events: any[]): Record<string, any[]> {
  return events.reduce((acc, event) => {
    for (const topic of (event.topics || [])) {
      if (!acc[topic]) acc[topic] = [];
      acc[topic].push(event);
    }
    return acc;
  }, {} as Record<string, any[]>);
}

function groupByParty(events: any[]): Record<string, any[]> {
  return events.reduce((acc, event) => {
    for (const party of (event.parties || [])) {
      if (!acc[party]) acc[party] = [];
      acc[party].push(event);
    }
    return acc;
  }, {} as Record<string, any[]>);
}

function getTimeRange(events: any[]): { start: string; end: string } {
  if (events.length === 0) {
    return { start: '', end: '' };
  }
  
  const dates = events.map(e => new Date(e.date).getTime());
  return {
    start: events.find(e => new Date(e.date).getTime() === Math.min(...dates))?.date || '',
    end: events.find(e => new Date(e.date).getTime() === Math.max(...dates))?.date || ''
  };
}

function getEventTypeName(type: string): string {
  const names: Record<string, string> = {
    'factual': 'Factual Events',
    'procedural': 'Procedural History',
    'legal': 'Legal Developments'
  };
  return names[type] || type;
}

function normalizeId(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function generateClusterName(cluster: EventCluster): string {
  // Analyze cluster events to generate descriptive name
  const descriptions = cluster.events.map(e => e.description.toLowerCase());
  
  // Look for common keywords
  const wordCount = new Map<string, number>();
  for (const desc of descriptions) {
    const words = desc.split(/\s+/);
    for (const word of words) {
      if (word.length > 4 && !['motion', 'filed', 'court', 'case', 'order'].includes(word)) {
        wordCount.set(word, (wordCount.get(word) || 0) + 1);
      }
    }
  }
  
  const topWord = Array.from(wordCount.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
  
  if (topWord) {
    return `Active Period: ${topWord.charAt(0).toUpperCase() + topWord.slice(1)}`;
  }
  
  return `Activity Cluster ${cluster.id.replace('cluster-', '')}`;
}

function getDaysBetween(start: string, end: string): number {
  return daysBetween(start, end);
}

function daysBetween(date1: string, date2: string): number {
  const d1 = new Date(date1);
  const d2 = new Date(date2);
  return Math.floor((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
}

async function getRawEventsFromFile(fileId: string, ownerId: string): Promise<any[]> {
  const stmt = db.prepare(`
    SELECT * FROM events WHERE fileId = ? AND ownerId = ?
  `);
  return stmt.all(ownerId, fileId);
}

async function findRelatedLegalTheories(event: any, ownerId: string): Promise<string[]> {
  // Use LLM or keyword matching to find related legal theories
  // For now, use simple keyword matching
  const theoryKeywords: Record<string, string[]> = {
    'discrimination': ['discrimination', 'bias', 'prejudice', 'protected class'],
    'harassment': ['harassment', 'hostile environment', 'unwelcome conduct'],
    'retaliation': ['retaliation', 'adverse action', 'punish'],
    'wrongful_termination': ['termination', 'fired', 'discharged', 'dismissed'],
    'breach_of_contract': ['breach', 'contract', 'agreement', 'promise'],
    'negligence': ['negligent', 'duty of care', 'breach of duty']
  };
  
  const desc = event.description.toLowerCase();
  const found: string[] = [];
  
  for (const [theory, keywords] of Object.entries(theoryKeywords)) {
    if (keywords.some(kw => desc.includes(kw))) {
      found.push(theory.replace(/_/g, ' ').toUpperCase());
    }
  }
  
  return found;
}

async function findRelatedTopics(event: any, ownerId: string): Promise<string[]> {
  // Extract topics from event description
  const topicKeywords = [
    'employment', 'workplace', 'hiring', 'promotion', 'compensation',
    'medical', 'health', 'disability', 'accommodation',
    'complaint', 'investigation', 'report', 'witness'
  ];
  
  const desc = event.description.toLowerCase();
  return topicKeywords.filter(keyword => desc.includes(keyword));
}

async function findInvolvedParties(event: any, ownerId: string): Promise<string[]> {
  // Extract party names (capitalized words that look like names)
  const namePattern = /\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/g;
  const matches = event.description.match(namePattern) || [];
  return [...new Set(matches)];
}

function extractCitationsFromEvent(description: string): any[] {
  // Simple citation extraction (can be enhanced with regex patterns)
  const citations: any[] = [];
  
  // Look for US Code citations (e.g., "42 U.S.C. § 1983")
  const uscPattern = /(\d+)\s+U\.?S\.?C\.?\s*§\s*(\d+)/gi;
  let match;
  while ((match = uscPattern.exec(description)) !== null) {
    citations.push({
      type: 'statute',
      citation: `${match[1]} U.S.C. § ${match[2]}`,
      title: parseInt(match[1]),
      section: match[2]
    });
  }
  
  // Look for case citations (e.g., "123 F.3d 456" or "567 U.S. 789")
  const casePattern = /(\d+)\s+(?:F\.\d+d|U\.S\.)\s+(\d+)/gi;
  while ((match = casePattern.exec(description)) !== null) {
    citations.push({
      type: 'case_law',
      citation: match[0]
    });
  }
  
  return citations;
}

function classifyEventType(description: string): 'factual' | 'procedural' | 'legal' {
  const desc = description.toLowerCase();
  
  const proceduralKeywords = [
    'motion', 'filed', 'hearing', 'order', 'ruling', 'brief', 'pleading',
    'complaint', 'answer', 'discovery', 'deposition', 'subpoena'
  ];
  
  const legalKeywords = [
    'holding', 'precedent', 'statute', 'regulation', 'jurisdiction',
    'cause of action', 'claim', 'defense'
  ];
  
  if (proceduralKeywords.some(kw => desc.includes(kw))) {
    return 'procedural';
  }
  
  if (legalKeywords.some(kw => desc.includes(kw))) {
    return 'legal';
  }
  
  return 'factual';
}

async function saveEnhancedEvents(events: any[], fileId: string, ownerId: string): Promise<void> {
  const session = getSession();
  
  try {
    if (session) {
      // Update Neo4j with enhanced event data
      for (const event of events) {
        await session.run(`
          MATCH (e:Event {description: $description, ownerId: $ownerId})
          SET e.eventType = $eventType,
              e.legalTheories = $legalTheories,
              e.topics = $topics,
              e.parties = $parties,
              e.citations = $citations
        `, {
          description: event.description,
          ownerId,
          eventType: event.eventType,
          legalTheories: event.legalTheories || [],
          topics: event.topics || [],
          parties: event.parties || [],
          citations: event.citations || []
        });
      }
    }
    
    // Update SQLite
    const stmt = db.prepare(`
      UPDATE events 
      SET type = ?, 
          properties = ?
      WHERE fileId = ? AND ownerId = ?
    `);
    
    for (const event of events) {
      stmt.run(
        event.eventType,
        JSON.stringify({
          legalTheories: event.legalTheories,
          topics: event.topics,
          parties: event.parties,
          citations: event.citations
        }),
        fileId,
        ownerId
      );
    }
  } catch (error) {
    console.error('[TimelineAgent] Save error:', error);
  } finally {
    if (session) await session.close();
  }
}
