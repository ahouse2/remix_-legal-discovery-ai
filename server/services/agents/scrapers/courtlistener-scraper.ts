import { embedText } from '../../llm.js';

/**
 * CourtListener Scraper Agent
 * Scrapes case law, dockets, and judicial opinions from CourtListener API
 */
export interface CourtListenerCase {
  id: string;
  caseName: string;
  court: string;
  filingDate?: string;
  decisionDate?: string;
  docketNumber: string;
  summary?: string;
  citations: string[];
  judges?: string[];
  attorneys?: string[];
  parties?: Array<{ name: string; role: string }>;
  opinionText?: string;
  embedding?: number[];
}

export class CourtListenerScraper {
  private apiKey: string;
  private baseUrl = 'https://www.courtlistener.com/api/rest/v4';

  constructor() {
    this.apiKey = process.env.COURT_LISTENER_API_KEY || '';
    if (!this.apiKey) {
      console.warn('[CourtListener] API key not configured');
    }
  }

  /**
   * Search for cases by query
   */
  async searchCases(query: string, options?: {
    court?: string;
    startDate?: string;
    endDate?: string;
    limit?: number;
  }): Promise<CourtListenerCase[]> {
    const params = new URLSearchParams({
      q: query,
      order_by: '-score',
      format: 'json'
    });

    if (options?.court) params.append('court', options.court);
    if (options?.startDate) params.append('filed_after', options.startDate);
    if (options?.endDate) params.append('filed_before', options.endDate);

    const url = `${this.baseUrl}/search/?${params.toString()}`;
    
    try {
      const response = await fetch(url, {
        headers: {
          'Authorization': `Token ${this.apiKey}`,
          'User-Agent': 'LegalDiscoveryAI/1.0'
        }
      });

      if (!response.ok) {
        throw new Error(`CourtListener API error: ${response.statusText}`);
      }

      const data = await response.json();
      const results = data.results || [];

      return results.slice(0, options?.limit || 10).map((item: any) => ({
        id: `cl-${item.id}`,
        caseName: item.caseName || 'Unknown Case',
        court: item.court_id || '',
        filingDate: item.date_filed || undefined,
        decisionDate: item.date_decided || undefined,
        docketNumber: item.docket_number || '',
        summary: item.description || undefined,
        citations: item.citation?.filter((c: any) => c.type === 'neutral')?.map((c: any) => c.citation) || [],
        judges: item.judges ? item.judges.split('; ') : undefined,
        attorneys: item.attorneys ? item.attorneys.split('; ') : undefined,
        parties: item.parties?.map((p: any) => ({
          name: p.name,
          role: p.role || 'party'
        }))
      }));
    } catch (error: any) {
      console.error('[CourtListener] Search failed:', error.message);
      return [];
    }
  }

  /**
   * Get full opinion text for a case
   */
  async getOpinion(caseId: string): Promise<string | null> {
    try {
      const response = await fetch(`${this.baseUrl}/opinions/${caseId}/`, {
        headers: {
          'Authorization': `Token ${this.apiKey}`,
          'User-Agent': 'LegalDiscoveryAI/1.0'
        }
      });

      if (!response.ok) return null;

      const data = await response.json();
      return data.opinion?.text || data.text || null;
    } catch (error: any) {
      console.error('[CourtListener] Failed to fetch opinion:', error.message);
      return null;
    }
  }

  /**
   * Search by citation
   */
  async searchByCitation(citation: string): Promise<CourtListenerCase[]> {
    const params = new URLSearchParams({
      citation: citation,
      format: 'json'
    });

    const url = `${this.baseUrl}/search/?${params.toString()}`;
    
    try {
      const response = await fetch(url, {
        headers: {
          'Authorization': `Token ${this.apiKey}`,
          'User-Agent': 'LegalDiscoveryAI/1.0'
        }
      });

      if (!response.ok) return [];

      const data = await response.json();
      return (data.results || []).slice(0, 5).map((item: any) => ({
        id: `cl-${item.id}`,
        caseName: item.caseName || 'Unknown Case',
        court: item.court_id || '',
        docketNumber: item.docket_number || '',
        filingDate: item.date_filed || undefined,
        decisionDate: item.date_decided || undefined,
        summary: item.description || undefined,
        citations: item.citation?.filter((c: any) => c.type === 'neutral')?.map((c: any) => c.citation) || []
      }));
    } catch (error: any) {
      console.error('[CourtListener] Citation search failed:', error.message);
      return [];
    }
  }

  /**
   * Enrich case with embedding for memory storage
   */
  async enrichCase(kase: CourtListenerCase): Promise<CourtListenerCase> {
    // Fetch full opinion if not present
    if (!kase.opinionText) {
      const opinionId = kase.id.replace('cl-', '');
      kase.opinionText = await this.getOpinion(opinionId) || undefined;
    }

    // Generate embedding from summary + opinion
    const textToEmbed = [
      kase.caseName,
      kase.summary || '',
      kase.opinionText?.substring(0, 5000) || ''
    ].join(' ').trim();

    if (textToEmbed.length > 0) {
      try {
        kase.embedding = await embedText(textToEmbed);
      } catch (error: any) {
        console.error('[CourtListener] Embedding failed:', error.message);
      }
    }

    return kase;
  }

  /**
   * Get recent cases from specific court
   */
  async getRecentCases(court: string, limit: number = 20): Promise<CourtListenerCase[]> {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    return this.searchCases('*', {
      court,
      startDate: thirtyDaysAgo.toISOString().split('T')[0],
      limit
    });
  }

  /**
   * Find cases citing a specific case
   */
  async findCitingCases(citedCaseId: string, limit: number = 10): Promise<CourtListenerCase[]> {
    try {
      const params = new URLSearchParams({
        q: `cites_to:${citedCaseId}`,
        order_by: '-date_filed',
        format: 'json'
      });

      const response = await fetch(`${this.baseUrl}/search/?${params.toString()}`, {
        headers: {
          'Authorization': `Token ${this.apiKey}`,
          'User-Agent': 'LegalDiscoveryAI/1.0'
        }
      });

      if (!response.ok) return [];

      const data = await response.json();
      return (data.results || []).slice(0, limit).map((item: any) => ({
        id: `cl-${item.id}`,
        caseName: item.caseName || 'Unknown Case',
        court: item.court_id || '',
        docketNumber: item.docket_number || '',
        filingDate: item.date_filed || undefined,
        decisionDate: item.date_decided || undefined,
        summary: item.description || undefined
      }));
    } catch (error: any) {
      console.error('[CourtListener] Citation lookup failed:', error.message);
      return [];
    }
  }
}
