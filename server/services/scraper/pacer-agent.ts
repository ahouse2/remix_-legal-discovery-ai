/**
 * PACER Agent - Pay-Per-Case Document Retrieval
 * Uses PACER API for official federal court documents
 * Note: PACER charges $0.10 per page (capped at $3.00 per document)
 * Free access for indigent users or < $30/quarter
 */

import axios from 'axios';
import { getSession } from '../neo4j.js';

// PACER Configuration
const PACER_API_BASE = process.env.PACER_API_URL || 'https://pacer.uscourts.gov/api';
const PACER_USERNAME = process.env.PACER_USERNAME;
const PACER_PASSWORD = process.env.PACER_PASSWORD;

interface PacerCredentials {
  username: string;
  password: string;
}

interface DocketEntry {
  id: string;
  entryNumber: number;
  dateFiled: string;
  description: string;
  documentType: string;
  pageCount?: number;
  cost?: number; // Estimated cost in cents
}

interface CaseDocket {
  caseId: string;
  caseName: string;
  caseNumber: string;
  court: string;
  dateOpened: string;
  natureOfSuit: string;
  causeOfAction: string;
  plaintiff: string[];
  defendant: string[];
  entries: DocketEntry[];
}

export async function authenticatePacer(): Promise<boolean> {
  if (!PACER_USERNAME || !PACER_PASSWORD) {
    console.warn('[PACER] Credentials not configured');
    return false;
  }

  try {
    // PACER authentication endpoint (simplified - actual implementation varies)
    const response = await axios.post(
      `${PACER_API_BASE}/auth`,
      { username: PACER_USERNAME, password: PACER_PASSWORD },
      { timeout: 5000 }
    );
    
    return response.status === 200;
  } catch (error: any) {
    console.error('[PACER] Authentication failed:', error.message);
    return false;
  }
}

export async function fetchCaseDocket(
  caseNumber: string, 
  court: string
): Promise<CaseDocket | null> {
  if (!await authenticatePacer()) {
    console.warn('[PACER] Cannot fetch docket - not authenticated');
    return null;
  }

  console.log(`[PACER] Fetching docket for ${caseNumber} (${court})...`);

  try {
    // This is a simplified example - actual PACER API integration requires
    // proper SOAP/REST calls to PACER's system
    const response = await axios.get(`${PACER_API_BASE}/dockets/${encodeURIComponent(caseNumber)}`, {
      params: { court },
      headers: getAuthHeaders()
    });

    const docket: CaseDocket = {
      caseId: response.data.case_id,
      caseName: response.data.case_name,
      caseNumber: response.data.case_number,
      court: response.data.court,
      dateOpened: response.data.date_opened,
      natureOfSuit: response.data.nature_of_suit,
      causeOfAction: response.data.cause_of_action,
      plaintiff: response.data.plaintiffs || [],
      defendant: response.data.defendants || [],
      entries: (response.data.entries || []).map((entry: any) => ({
        id: entry.id,
        entryNumber: entry.entry_number,
        dateFiled: entry.date_filed,
        description: entry.description,
        documentType: entry.document_type,
        pageCount: entry.page_count,
        cost: entry.page_count ? Math.min(entry.page_count * 10, 300) : 0
      }))
    };

    console.log(`[PACER] Retrieved ${docket.entries.length} docket entries`);
    return docket;
  } catch (error: any) {
    console.error('[PACER] Docket fetch error:', error.message);
    return null;
  }
}

export async function downloadDocument(
  documentId: string,
  caseId: string
): Promise<{ content: string; pageCount: number; cost: number } | null> {
  if (!await authenticatePacer()) {
    console.warn('[PACER] Cannot download - not authenticated');
    return null;
  }

  console.log(`[PACER] Downloading document ${documentId}...`);

  try {
    const response = await axios.get(`${PACER_API_BASE}/documents/${documentId}`, {
      params: { case_id: caseId },
      responseType: 'text',
      headers: getAuthHeaders()
    });

    const pageCount = estimatePageCount(response.data);
    const cost = Math.min(pageCount * 10, 300); // $0.10/page, max $3.00

    console.log(`[PACER] Downloaded ${pageCount} pages ($${(cost / 100).toFixed(2)})`);
    
    return {
      content: response.data,
      pageCount,
      cost
    };
  } catch (error: any) {
    console.error('[PACER] Document download error:', error.message);
    return null;
  }
}

export async function storeDocketInGraph(
  docket: CaseDocket,
  ownerId: string = 'local-user'
): Promise<boolean> {
  const session = getSession();
  
  try {
    // Store case metadata
    await session.run(`
      MERGE (p:PacerCase {
        pacerId: $pacerId,
        caseNumber: $caseNumber,
        caseName: $caseName,
        court: $court,
        dateOpened: $dateOpened
      })
      SET p.natureOfSuit = $natureOfSuit,
          p.causeOfAction = $causeOfAction,
          p.plaintiffs = $plaintiff,
          p.defendants = $defendant,
          p.ownerId = $ownerId,
          p.scrapedAt = datetime()
      RETURN p
    `, {
      pacerId: docket.caseId,
      caseNumber: docket.caseNumber,
      caseName: docket.caseName,
      court: docket.court,
      dateOpened: docket.dateOpened,
      natureOfSuit: docket.natureOfSuit,
      causeOfAction: docket.causeOfAction,
      plaintiff: docket.plaintiff,
      defendant: docket.defendant,
      ownerId
    });

    // Store docket entries as events
    for (const entry of docket.entries) {
      await session.run(`
        MATCH (c:PacerCase {pacerId: $pacerId})
        CREATE (e:DocketEvent {
          entryNumber: $entryNumber,
          description: $description,
          documentType: $documentType,
          dateFiled: $dateFiled,
          pacerId: $pacerId
        })
        MERGE (c)-[:HAS_EVENT]->(e)
      `, {
        pacerId: docket.caseId,
        entryNumber: entry.entryNumber,
        description: entry.description,
        documentType: entry.documentType,
        dateFiled: entry.dateFiled
      });
    }

    console.log(`[PACER] Stored docket with ${docket.entries.length} entries in Neo4j`);
    return true;
  } catch (error: any) {
    console.error('[PACER] Graph storage error:', error.message);
    return false;
  } finally {
    await session.close();
  }
}

function getAuthHeaders(): any {
  if (!PACER_USERNAME || !PACER_PASSWORD) {
    return {};
  }
  
  const auth = Buffer.from(`${PACER_USERNAME}:${PACER_PASSWORD}`).toString('base64');
  return {
    'Authorization': `Basic ${auth}`
  };
}

function estimatePageCount(text: string): number {
  // Rough estimate: ~250 words per page for legal documents
  const wordCount = text.split(/\s+/).length;
  return Math.ceil(wordCount / 250);
}

export async function checkPacerBalance(): Promise<{ balance: number; quarterTotal: number } | null> {
  if (!await authenticatePacer()) {
    return null;
  }

  try {
    const response = await axios.get(`${PACER_API_BASE}/account/balance`, {
      headers: getAuthHeaders()
    });

    return {
      balance: response.data.balance,
      quarterTotal: response.data.quarter_to_date_total
    };
  } catch (error: any) {
    console.error('[PACER] Balance check error:', error.message);
    return null;
  }
}
