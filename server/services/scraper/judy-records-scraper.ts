/**
 * Judy Records Scraper - No-API Court Document Extraction
 * Uses Puppeteer to scrape publicly available court records from Judy Records
 * Note: Respect robots.txt and rate limits; this is for educational/research use
 */

import puppeteer from 'puppeteer';
import { getSession } from '../neo4j.js';

const JUDY_BASE_URL = 'https://www.judyrecords.com';

interface JudyCaseResult {
  caseName: string;
  caseNumber: string;
  court: string;
  dateFiled: string;
  status: string;
  parties: string[];
  attorneys: string[];
  docketEntries: JudyDocketEntry[];
}

interface JudyDocketEntry {
  date: string;
  description: string;
  documentUrl?: string;
}

interface SearchOptions {
  partyName?: string;
  attorneyName?: string;
  caseNumber?: string;
  court?: string;
  state?: string;
}

export async function searchJudyRecords(options: SearchOptions): Promise<JudyCaseResult[]> {
  console.log('[Judy] Searching Judy Records...', options);

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  try {
    const page = await browser.newPage();
    
    // Set realistic user agent
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    
    // Navigate to search page
    await page.goto(`${JUDY_BASE_URL}/search`, { waitUntil: 'networkidle2' });
    
    // Build search query based on provided options
    const queryParams = new URLSearchParams();
    if (options.partyName) queryParams.set('party', options.partyName);
    if (options.attorneyName) queryParams.set('attorney', options.attorneyName);
    if (options.caseNumber) queryParams.set('case_number', options.caseNumber);
    if (options.court) queryParams.set('court', options.court);
    if (options.state) queryParams.set('state', options.state);
    
    const searchUrl = `${JUDY_BASE_URL}/search?${queryParams.toString()}`;
    await page.goto(searchUrl, { waitUntil: 'networkidle2' });
    
    // Wait for results to load
    await page.waitForSelector('.case-result, .result-item', { timeout: 10000 }).catch(() => {
      console.warn('[Judy] No results found or different selector structure');
    });
    
    // Extract case results
    const results = await page.evaluate(() => {
      const extractResults = [];
      const resultElements = document.querySelectorAll('.case-result, .result-item, [data-case-id]');
      
      for (const el of Array.from(resultElements).slice(0, 20)) {
        try {
          const caseName = el.querySelector('.case-name, h3, .title')?.textContent?.trim() || '';
          const caseNumber = el.querySelector('.case-number, .docket-number')?.textContent?.trim() || '';
          const court = el.querySelector('.court, .jurisdiction')?.textContent?.trim() || '';
          const dateFiled = el.querySelector('.date-filed, .file-date, time')?.getAttribute('datetime') || 
                           el.querySelector('.date-filed, .file-date, time')?.textContent?.trim() || '';
          const status = el.querySelector('.status, .case-status')?.textContent?.trim() || '';
          
          if (caseName || caseNumber) {
            extractResults.push({
              caseName,
              caseNumber,
              court,
              dateFiled,
              status,
              parties: [],
              attorneys: [],
              docketEntries: []
            });
          }
        } catch (e) {
          continue;
        }
      }
      
      return extractResults;
    });
    
    console.log(`[Judy] Found ${results.length} cases`);
    return results;
    
  } catch (error: any) {
    console.error('[Judy] Search error:', error.message);
    return [];
  } finally {
    await browser.close();
  }
}

export async function fetchCaseDetails(caseUrl: string): Promise<JudyCaseResult | null> {
  console.log('[Judy] Fetching case details...');

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');
    
    await page.goto(caseUrl, { waitUntil: 'networkidle2' });
    
    const caseDetails = await page.evaluate(() => {
      // Extract parties
      const parties: string[] = [];
      document.querySelectorAll('.party, .plaintiff, .defendant').forEach(el => {
        const text = el.textContent?.trim();
        if (text) parties.push(text);
      });
      
      // Extract attorneys
      const attorneys: string[] = [];
      document.querySelectorAll('.attorney, .counsel').forEach(el => {
        const text = el.textContent?.trim();
        if (text) attorneys.push(text);
      });
      
      // Extract docket entries
      const docketEntries: any[] = [];
      document.querySelectorAll('.docket-entry, .entry').forEach(el => {
        const date = el.querySelector('.date, time')?.textContent?.trim() || '';
        const description = el.querySelector('.description, .entry-text')?.textContent?.trim() || '';
        const documentUrl = el.querySelector('a[href*="/document"]')?.getAttribute('href') || undefined;
        
        if (date || description) {
          docketEntries.push({ date, description, documentUrl });
        }
      });
      
      return {
        caseName: document.querySelector('h1, .case-title')?.textContent?.trim() || '',
        caseNumber: document.querySelector('.case-number, .docket-number')?.textContent?.trim() || '',
        court: document.querySelector('.court-info, .jurisdiction')?.textContent?.trim() || '',
        dateFiled: document.querySelector('time, .file-date')?.getAttribute('datetime') || '',
        status: document.querySelector('.status-badge, .case-status')?.textContent?.trim() || '',
        parties,
        attorneys,
        docketEntries
      };
    });
    
    console.log(`[Judy] Retrieved case: ${caseDetails.caseName}`);
    return caseDetails;
    
  } catch (error: any) {
    console.error('[Judy] Details fetch error:', error.message);
    return null;
  } finally {
    await browser.close();
  }
}

export async function storeJudyCaseInGraph(
  caseData: JudyCaseResult,
  ownerId: string = 'local-user'
): Promise<boolean> {
  const session = getSession();
  
  try {
    // Store case in Neo4j
    await session.run(`
      MERGE (j:JudyCase {
        caseNumber: $caseNumber,
        caseName: $caseName,
        court: $court,
        dateFiled: $dateFiled
      })
      SET j.status = $status,
          j.parties = $parties,
          j.attorneys = $attorneys,
          j.ownerId = $ownerId,
          j.scrapedAt = datetime()
      RETURN j
    `, {
      caseNumber: caseData.caseNumber,
      caseName: caseData.caseName,
      court: caseData.court,
      dateFiled: caseData.dateFiled,
      status: caseData.status,
      parties: caseData.parties,
      attorneys: caseData.attorneys,
      ownerId
    });

    // Store docket entries
    for (const entry of caseData.docketEntries) {
      await session.run(`
        MATCH (c:JudyCase {caseNumber: $caseNumber})
        CREATE (e:DocketEvent {
          date: $date,
          description: $description,
          source: 'judy'
        })
        MERGE (c)-[:HAS_EVENT]->(e)
      `, {
        caseNumber: caseData.caseNumber,
        date: entry.date,
        description: entry.description
      });
    }

    console.log(`[Judy] Stored case with ${caseData.docketEntries.length} entries in Neo4j`);
    return true;
  } catch (error: any) {
    console.error('[Judy] Graph storage error:', error.message);
    return false;
  } finally {
    await session.close();
  }
}
