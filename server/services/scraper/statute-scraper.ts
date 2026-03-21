/**
 * Statute Scraper - US Code and State Law Extraction
 * Scrapes government sources for statutes, regulations, and codes
 * Sources: USC (Congress.gov), CFR, State Codes
 */

import axios from 'axios';
import { load } from 'cheerio';
import { getSession } from '../neo4j.js';

const USC_API_BASE = 'https://api.congress.gov/v3';
const USC_WEB_BASE = 'https://www.law.cornell.edu/uscode/text';

interface Statute {
  citation: string;
  title: string;
  section: string;
  text: string;
  subsections?: StatuteSubsection[];
  relatedSections?: string[];
}

interface StatuteSubsection {
  label: string;
  text: string;
}

interface SearchOptions {
  query?: string;
  title?: number;
  section?: string;
  year?: number;
}

let lastRequestTime = 0;
const RATE_LIMIT_DELAY = 2000; // 2 second delay between requests

async function rateLimitedRequest<T>(url: string): Promise<any> {
  const now = Date.now();
  const timeSinceLastRequest = now - lastRequestTime;
  
  if (timeSinceLastRequest < RATE_LIMIT_DELAY) {
    await new Promise(resolve => setTimeout(resolve, RATE_LIMIT_DELAY - timeSinceLastRequest));
  }
  
  try {
    const response = await axios.get(url);
    lastRequestTime = Date.now();
    return response.data;
  } catch (error: any) {
    console.error('[Statute] Request error:', error.message);
    return null;
  }
}

export async function searchUSC(options: SearchOptions): Promise<Statute[]> {
  const { query, title, section } = options;
  
  console.log('[Statute] Searching US Code...', { query, title, section });

  // If we have specific title/section, fetch directly
  if (title && section) {
    return fetchUSCSection(title, section);
  }

  // Otherwise search by query using LII Cornell (more accessible than Congress.gov API)
  try {
    const searchUrl = `https://www.law.cornell.edu/search/site?query=${encodeURIComponent(query || '')}&type=u`;
    const html = await rateLimitedRequest(searchUrl);
    
    if (!html) return [];
    
    const $ = load(html);
    const statutes: Statute[] = [];
    
    $('.search-result').each((i, el) => {
      const citation = $(el).find('.citation').text().trim();
      const title = $(el).find('h3').text().trim();
      const text = $(el).find('.snippet').text().trim();
      
      if (citation && citation.match(/\d+ U\.S\.C\.?/)) {
        statutes.push({
          citation,
          title,
          section: extractSectionFromCitation(citation),
          text,
        });
      }
    });
    
    console.log(`[Statute] Found ${statutes.length} statutes`);
    return statutes;
    
  } catch (error: any) {
    console.error('[Statute] USC search error:', error.message);
    return [];
  }
}

export async function fetchUSCSection(title: number, section: string): Promise<Statute[]> {
  console.log(`[Statute] Fetching ${title} U.S.C. § ${section}...`);

  try {
    const url = `${USC_WEB_BASE}/${title}/${section.replace(/\//g, '-')}`;
    const html = await rateLimitedRequest(url);
    
    if (!html) return [];
    
    const $ = load(html);
    const statuteText = $('.uscode-section-text').html() || '';
    const statuteTitle = $('h1').first().text().trim();
    
    // Parse subsections
    const subsections: StatuteSubsection[] = [];
    $('.uscode-section-content > p, .uscode-section-content > div').each((i, el) => {
      const text = $(el).text().trim();
      const label = $(el).find('strong').first().text().trim() || `(${String.fromCharCode(97 + i)})`;
      
      if (text) {
        subsections.push({
          label,
          text: text.replace(label, '').trim()
        });
      }
    });
    
    // Find related sections
    const relatedSections: string[] = [];
    $('.cross-reference a').each((i, el) => {
      const ref = $(el).attr('href');
      if (ref) relatedSections.push(ref);
    });
    
    const statute: Statute = {
      citation: `${title} U.S.C. § ${section}`,
      title: statuteTitle,
      section,
      text: statuteText,
      subsections: subsections.length > 0 ? subsections : undefined,
      relatedSections: relatedSections.length > 0 ? relatedSections : undefined
    };
    
    console.log(`[Statute] Retrieved ${statute.citation}`);
    return [statute];
    
  } catch (error: any) {
    console.error('[Statute] Section fetch error:', error.message);
    return [];
  }
}

export async function searchCFR(options: SearchOptions): Promise<Statute[]> {
  const { query, title } = options;
  
  console.log('[Statute] Searching Code of Federal Regulations...', { query, title });

  try {
    const searchUrl = query 
      ? `https://www.ecfr.gov/current/search?query=${encodeURIComponent(query)}`
      : `https://www.ecfr.gov/current/title-${title || 1}`;
    
    const html = await rateLimitedRequest(searchUrl);
    
    if (!html) return [];
    
    const $ = load(html);
    const regulations: Statute[] = [];
    
    $('.result, .section').each((i, el) => {
      const citation = $(el).find('.citation').text().trim();
      const title = $(el).find('h3, h4').first().text().trim();
      const text = $(el).find('.text, .summary').text().trim();
      
      if (citation && citation.match(/\d+ C\.F\.R\.?/)) {
        regulations.push({
          citation,
          title,
          section: extractSectionFromCitation(citation),
          text,
        });
      }
    });
    
    console.log(`[Statute] Found ${regulations.length} CFR sections`);
    return regulations;
    
  } catch (error: any) {
    console.error('[Statute] CFR search error:', error.message);
    return [];
  }
}

export async function storeStatuteInGraph(
  statute: Statute,
  ownerId: string = 'local-user'
): Promise<boolean> {
  const session = getSession();
  
  try {
    // Store statute node
    await session.run(`
      MERGE (s:Statute {
        citation: $citation,
        title: $titleNum,
        section: $section
      })
      SET s.statuteTitle = $statuteTitle,
          s.text = $text,
          s.subsections = $subsections,
          s.ownerId = $ownerId,
          s.scrapedAt = datetime()
      RETURN s
    `, {
      citation: statute.citation,
      titleNum: parseInt(statute.title) || 0,
      section: statute.section,
      statuteTitle: statute.title,
      text: statute.text,
      subsections: statute.subsections?.map(s => s.label + ': ' + s.text) || [],
      ownerId
    });

    // Link related statutes
    if (statute.relatedSections) {
      for (const related of statute.relatedSections) {
        await session.run(`
          MATCH (s:Statute {citation: $citation})
          MERGE (r:Statute {citation: $related})
          MERGE (s)-[:RELATED_TO]->(r)
        `, { citation: statute.citation, related });
      }
    }

    console.log(`[Statute] Stored ${statute.citation} in Neo4j`);
    return true;
  } catch (error: any) {
    console.error('[Statute] Graph storage error:', error.message);
    return false;
  } finally {
    await session.close();
  }
}

export async function findStatutesByTopic(
  topic: string,
  limit: number = 10
): Promise<Statute[]> {
  console.log(`[Statute] Finding statutes related to: ${topic}...`);
  
  // Search both USC and CFR
  const [uscResults, cfrResults] = await Promise.all([
    searchUSC({ query: topic }),
    searchCFR({ query: topic })
  ]);
  
  const combined = [...uscResults, ...cfrResults].slice(0, limit);
  console.log(`[Statute] Found ${combined.length} relevant statutes`);
  
  return combined;
}

function extractSectionFromCitation(citation: string): string {
  const match = citation.match(/§\s*([\d\w\-]+)/);
  return match ? match[1] : '';
}
