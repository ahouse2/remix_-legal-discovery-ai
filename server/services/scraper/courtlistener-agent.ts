/**
 * CourtListener Agent - Free Case Law Scraping
 * Uses CourtListener RECAP API to fetch case law, citations, and metadata
 * API Docs: https://www.courtlistener.com/help/api/rest/
 */

import axios from 'axios';
import { getSession } from '../neo4j.js';

const BASE_URL = 'https://www.courtlistener.com/api/rest/v4';
const RATE_LIMIT_DELAY = 6000; // 10 requests per minute (6000ms)

export interface CourtListenerCase {
  id: number;
  caseName: string;
  caseNumber: string;
  court: string;
  dateFiled: string;
  citation: string;
  docketNumber: string;
  judges: string[];
  parties: string[];
  opinionText?: string;
}

interface SearchOptions {
  query?: string;
  court?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
}

let lastRequestTime = 0;

async function rateLimitedRequest<T>(url: string, params?: any): Promise<T> {
  const now = Date.now();
  const timeSinceLastRequest = now - lastRequestTime;
  
  if (timeSinceLastRequest < RATE_LIMIT_DELAY) {
    await new Promise(resolve => setTimeout(resolve, RATE_LIMIT_DELAY - timeSinceLastRequest));
  }
  
  try {
    const response = await axios.get(url, { params });
    lastRequestTime = Date.now();
    return response.data as T;
  } catch (error: any) {
    if (error.response?.status === 429) {
      console.warn('[CourtListener] Rate limited, waiting 30 seconds...');
      await new Promise(resolve => setTimeout(resolve, 30000));
      return rateLimitedRequest(url, params);
    }
    throw error;
  }
}

export async function searchCases(options: SearchOptions): Promise<CourtListenerCase[]> {
  const { 
    query = '', 
    court, 
    startDate, 
    endDate, 
    limit = 20 
  } = options;

  console.log(`[CourtListener] Searching cases: ${query || 'all'}...`);

  try {
    const params: any = {
      q: query,
      order_by: '-dateFiled',
      size: limit,
    };

    if (court) params.court = court;
    if (startDate) params.file_date__gte = startDate;
    if (endDate) params.file_date__lte = endDate;

    const data = await rateLimitedRequest<any>(`${BASE_URL}/search/`, params);
    
    const cases: CourtListenerCase[] = data.results ? data.results.map((result: any) => ({
      id: result.id,
      caseName: result.caseName,
      caseNumber: result.docketNumber,
      court: result.court_full || result.court,
      dateFiled: result.dateFiled,
      citation: result.citation?.join(', ') || '',
      docketNumber: result.docketNumber,
      judges: result.judges || [],
      parties: result.parties || [],
      opinionText: result.opinion_text ? result.opinion_text.substring(0, 500) : undefined
    })) : [];

    console.log(`[CourtListener] Found ${cases.length} cases`);
    return cases;
  } catch (error: any) {
    console.error('[CourtListener] Search error:', error.message);
    return [];
  }
}

export async function fetchCaseById(caseId: number): Promise<CourtListenerCase | null> {
  console.log(`[CourtListener] Fetching case ${caseId}...`);

  try {
    const data = await rateLimitedRequest<any>(`${BASE_URL}/search/${caseId}/`);
    
    if (!data) return null;

    const caseData: CourtListenerCase = {
      id: data.id,
      caseName: data.caseName,
      caseNumber: data.docketNumber,
      court: data.court_full || data.court,
      dateFiled: data.dateFiled,
      citation: data.citation?.join(', ') || '',
      docketNumber: data.docketNumber,
      judges: data.judges || [],
      parties: data.parties || [],
      opinionText: data.opinion_text,
    };

    console.log(`[CourtListener] Retrieved case: ${caseData.caseName}`);
    return caseData;
  } catch (error: any) {
    console.error('[CourtListener] Fetch error:', error.message);
    return null;
  }
}

export async function searchByCitation(citation: string): Promise<CourtListenerCase[]> {
  console.log(`[CourtListener] Searching by citation: ${citation}...`);
  return searchCases({ query: `citation:"${citation}"`, limit: 10 });
}

export async function storeCaseInGraph(caseData: CourtListenerCase, ownerId: string = 'local-user'): Promise<boolean> {
  const session = getSession();
  
  try {
    // Store case document node
    await session.run(`
      MERGE (c:CaseLaw {
        clId: $clId,
        caseName: $caseName,
        citation: $citation,
        court: $court,
        dateFiled: $dateFiled,
        docketNumber: $docketNumber,
        scrapedAt: datetime()
      })
      SET c.judges = $judges,
          c.parties = $parties,
          c.opinionSummary = $opinionSummary,
          c.ownerId = $ownerId
      RETURN c
    `, {
      clId: caseData.id.toString(),
      caseName: caseData.caseName,
      citation: caseData.citation,
      court: caseData.court,
      dateFiled: caseData.dateFiled,
      docketNumber: caseData.docketNumber,
      judges: caseData.judges,
      parties: caseData.parties,
      opinionSummary: caseData.opinionText?.substring(0, 1000) || '',
      ownerId,
    });

    // Extract and store legal claims mentioned
    if (caseData.opinionText) {
      const claimKeywords = extractLegalClaims(caseData.opinionText);
      
      for (const claim of claimKeywords) {
        await session.run(`
          MATCH (c:CaseLaw {clId: $clId})
          MERGE (cl:LegalClaim {name: $claim, type: 'cause_of_action'})
          MERGE (c)-[:SUPPORTS]->(cl)
        `, { clId: caseData.id.toString(), claim });
      }
    }

    console.log(`[CourtListener] Stored case ${caseData.caseName} in Neo4j`);
    return true;
  } catch (error: any) {
    console.error('[CourtListener] Graph storage error:', error.message);
    return false;
  } finally {
    await session.close();
  }
}

function extractLegalClaims(text: string): string[] {
  const commonClaims = [
    'discrimination', 'harassment', 'retaliation', 'wrongful termination',
    'breach of contract', 'negligence', 'fraud', 'defamation',
    'civil rights violation', 'due process', 'equal protection'
  ];
  
  const found: string[] = [];
  const lowerText = text.toLowerCase();
  
  for (const claim of commonClaims) {
    if (lowerText.includes(claim)) {
      found.push(claim.replace(/\s+/g, '_').toUpperCase());
    }
  }
  
  return found;
}

export async function findMissingAuthorities(citations: string[], ownerId: string = 'local-user'): Promise<string[]> {
  const session = getSession();
  
  try {
    // Check which citations are already in graph
    const existingResult = await session.run(`
      UNWIND $citations AS citation
      MATCH (c:CaseLaw)
      WHERE c.citation CONTAINS citation OR c.clId IN $citations
      RETURN collect(c.citation) as existing
    `, { citations });

    const existing = existingResult.records[0]?.get('existing') || [];
    const missing = citations.filter(c => !existing.includes(c));
    
    console.log(`[CourtListener] Found ${missing.length} missing authorities out of ${citations.length}`);
    return missing;
  } catch (error: any) {
    console.error('[CourtListener] Authority check error:', error.message);
    return citations;
  } finally {
    await session.close();
  }
}
