/**
 * PACER Scraper Agent
 * Public Access to Court Electronic Records - Federal court system
 * Note: Requires PACER account and has usage fees ($0.10/page)
 */
import { Browser } from 'playwright';

export interface PacerCase {
  id: string;
  caseNumber: string;
  court: string; // e.g., "C.D. Cal." or "9th Circuit"
  docketNumber?: string;
  filingDate?: string;
  closingDate?: string;
  caseType: 'civil' | 'criminal' | 'bankruptcy' | 'appellate';
  natureOfSuit?: string;
  parties: Array<{
    name: string;
    role: 'plaintiff' | 'defendant' | 'petitioner' | 'respondent' | 'debtor' | 'creditor';
    attorney?: string;
  }>;
  judges?: string[];
  documents: Array<{
    id: string;
    number: string; // Docket entry number
    description: string;
    date: string;
    pages?: number;
    available: boolean;
  }>;
}

export class PacerScraper {
  private username: string;
  private password: string;
  private baseUrl = 'https://pacer.login.uscourts.gov';
  private browser: Browser | null = null;
  private authenticated = false;

  constructor() {
    this.username = process.env.PACER_USERNAME || '';
    this.password = process.env.PACER_PASSWORD || '';
    
    if (!this.username || !this.password) {
      console.warn('[PACER] Credentials not configured');
    }
  }

  /**
   * Initialize browser and authenticate
   */
  private async getBrowser(): Promise<Browser> {
    if (!this.browser) {
      const { chromium } = await import('playwright');
      this.browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
      });
    }
    return this.browser;
  }

  /**
   * Authenticate with PACER
   */
  async authenticate(): Promise<boolean> {
    if (this.authenticated) return true;
    if (!this.username || !this.password) return false;

    const browser = await this.getBrowser();
    const page = await browser.newPage();

    try {
      await page.goto(this.baseUrl, { waitUntil: 'networkidle', timeout: 30000 });
      
      // Fill credentials
      await page.fill('input[name="login"]', this.username);
      await page.fill('input[type="password"]', this.password);
      
      // Submit login
      await page.click('input[type="submit"]');
      await page.waitForNavigation({ waitUntil: 'networkidle', timeout: 10000 });

      // Check if login succeeded
      const currentUrl = page.url();
      this.authenticated = !currentUrl.includes('login_failed');
      
      if (!this.authenticated) {
        console.error('[PACER] Authentication failed');
      }

      return this.authenticated;
    } catch (error: any) {
      console.error('[PACER] Authentication error:', error.message);
      return false;
    } finally {
      await page.close();
    }
  }

  /**
   * Close browser
   */
  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.authenticated = false;
    }
  }

  /**
   * Search cases by party name in federal courts
   */
  async searchByPartyName(name: string, options?: {
    court?: string;
    caseType?: 'civil' | 'criminal' | 'bankruptcy';
    limit?: number;
  }): Promise<PacerCase[]> {
    if (!await this.authenticate()) {
      throw new Error('PACER authentication required');
    }

    const browser = await this.getBrowser();
    const page = await browser.newPage();

    try {
      // Navigate to CM/ECF search
      await page.goto('https://pacer.uscourts.gov/find-case', {
        waitUntil: 'networkidle',
        timeout: 30000
      });

      // Select court if specified
      if (options?.court) {
        await page.selectOption('select[name="court"]', options.court);
      }

      // Fill party name
      await page.fill('input[name="party_name"]', name);

      // Select case type
      if (options?.caseType) {
        await page.selectOption('select[name="case_type"]', options.caseType);
      }

      // Submit search
      await page.click('button[type="submit"]');
      await page.waitForSelector('.results-table', { timeout: 15000 });

      // Extract results
      const results = await page.$$eval('.result-row', (items) =>
        items.map((item: any) => ({
          caseNumber: item.querySelector('.case-number')?.textContent?.trim() || '',
          court: item.querySelector('.court')?.textContent?.trim() || '',
          filingDate: item.querySelector('.filing-date')?.textContent?.trim() || '',
          caseType: (item.querySelector('.case-type')?.textContent?.toLowerCase().trim() || 'civil') as any,
          parties: []
        }))
      );

      return results.slice(0, options?.limit || 10).map((result: any, index: number) => ({
        ...result,
        id: `pacer-${Date.now()}-${index}`,
        documents: []
      }));
    } catch (error: any) {
      console.error('[PACER] Search failed:', error.message);
      return [];
    } finally {
      await page.close();
    }
  }

  /**
   * Get case details by case number
   */
  async getCaseDetails(caseNumber: string, court: string): Promise<PacerCase | null> {
    if (!await this.authenticate()) {
      throw new Error('PACER authentication required');
    }

    const browser = await this.getBrowser();
    const page = await browser.newPage();

    try {
      // Navigate to case search
      const searchUrl = `https://dcm.ecf.uscourts.gov/cgi-bin/iquery.pl?case_number=${encodeURIComponent(caseNumber)}`;
      await page.goto(searchUrl, {
        waitUntil: 'networkidle',
        timeout: 30000
      });

      await page.waitForSelector('.case-details', { timeout: 10000 });

      // Extract comprehensive case data
      const caseData = await page.evaluate(() => {
        const extractText = (selector: string) => 
          document.querySelector(selector)?.textContent?.trim() || '';

        const extractParties = () => {
          const parties: any[] = [];
          document.querySelectorAll('.party-row').forEach((row: any) => {
            parties.push({
              name: row.querySelector('.party-name')?.textContent?.trim() || '',
              role: row.querySelector('.party-role')?.textContent?.toLowerCase().trim() || 'other',
              attorney: row.querySelector('.attorney')?.textContent?.trim() || undefined
            });
          });
          return parties;
        };

        const extractDocketEntries = () => {
          const entries: any[] = [];
          document.querySelectorAll('.docket-entry').forEach((entry: any) => {
            entries.push({
              id: entry.dataset?.id || '',
              number: entry.querySelector('.entry-number')?.textContent?.trim() || '',
              description: entry.querySelector('.entry-description')?.textContent?.trim() || '',
              date: entry.querySelector('.entry-date')?.textContent?.trim() || '',
              pages: parseInt(entry.querySelector('.pages')?.textContent?.trim() || '0'),
              available: !entry.querySelector('.unavailable')
            });
          });
          return entries;
        };

        return {
          caseNumber: extractText('.case-number'),
          docketNumber: extractText('.docket-number'),
          court: extractText('.court-name'),
          filingDate: extractText('.filing-date'),
          closingDate: extractText('.closing-date') || undefined,
          caseType: (extractText('.case-type')?.toLowerCase() || 'civil') as any,
          natureOfSuit: extractText('.nature-of-suit') || undefined,
          parties: extractParties(),
          judges: extractText('.judge-names')?.split(', ') || [],
          documents: extractDocketEntries()
        };
      });

      return {
        ...caseData,
        id: `pacer-${Date.now()}`
      };
    } catch (error: any) {
      console.error('[PACER] Failed to fetch case details:', error.message);
      return null;
    } finally {
      await page.close();
    }
  }

  /**
   * Download a specific document
   * Note: This incurs PACER fees
   */
  async downloadDocument(documentId: string, caseNumber: string): Promise<{
    content: Buffer;
    pageCount: number;
    cost: number;
  } | null> {
    if (!await this.authenticate()) {
      throw new Error('PACER authentication required');
    }

    const browser = await this.getBrowser();
    const page = await browser.newPage();

    try {
      // Navigate to document retrieval
      const docUrl = `https://ecf.uscourts.gov/cgi-bin/show_doc.pl?docid=${documentId}&caseid=${caseNumber}`;
      await page.goto(docUrl, {
        waitUntil: 'networkidle',
        timeout: 30000
      });

      // Wait for PDF to load
      await page.waitForSelector('embed[type="application/pdf"], iframe[src*=".pdf"]', {
        timeout: 10000
      });

      // Get page count and calculate cost
      const pageCount = await page.evaluate(() => {
        // Try to extract page count from PACER disclaimer
        const disclaimer = document.querySelector('.pacer-disclaimer')?.textContent || '';
        const match = disclaimer.match(/(\d+)\s+pages?/i);
        return match ? parseInt(match[1]) : 1;
      });

      // Download PDF
      const pdfBuffer = await page.pdf({
        printBackground: true
      });

      const cost = Math.max(0.10, pageCount * 0.10); // Minimum $0.10

      return {
        content: pdfBuffer,
        pageCount,
        cost
      };
    } catch (error: any) {
      console.error('[PACER] Document download failed:', error.message);
      return null;
    } finally {
      await page.close();
    }
  }

  /**
   * Get recent filings for a court
   */
  async getRecentFilings(court: string, limit: number = 20): Promise<PacerCase[]> {
    if (!await this.authenticate()) {
      throw new Error('PACER authentication required');
    }

    const browser = await this.getBrowser();
    const page = await browser.newPage();

    try {
      // Navigate to court's recent filings
      const courtUrl = `https://${court.toLowerCase().replace(/\s+/g, '-')}.uscourts.gov/ecf`;
      await page.goto(courtUrl, {
        waitUntil: 'networkidle',
        timeout: 30000
      });

      // Find recent filings link
      await page.click('a[href*="recent_filings"]');
      await page.waitForSelector('.filings-table', { timeout: 10000 });

      const results = await page.$$eval('.filing-row', (items) =>
        items.map((item: any) => ({
          caseNumber: item.querySelector('.case-num')?.textContent?.trim() || '',
          filingDate: item.querySelector('.date')?.textContent?.trim() || '',
          description: item.querySelector('.desc')?.textContent?.trim() || '',
          caseType: 'civil' as const
        }))
      );

      return results.slice(0, limit).map((result: any, index: number) => ({
        ...result,
        id: `pacer-recent-${Date.now()}-${index}`,
        court,
        documents: [],
        parties: []
      }));
    } catch (error: any) {
      console.error('[PACER] Recent filings fetch failed:', error.message);
      return [];
    } finally {
      await page.close();
    }
  }

  /**
   * Monitor docket for new entries
   */
  async monitorDocket(caseNumber: string, callback: (newEntries: any[]) => void): Promise<() => void> {
    let lastKnownEntryCount = 0;
    let monitoring = true;

    const checkForUpdates = async () => {
      if (!monitoring) return;

      try {
        const caseData = await this.getCaseDetails(caseNumber, '');
        if (caseData && caseData.documents.length > 0) {
          if (lastKnownEntryCount === 0) {
            lastKnownEntryCount = caseData.documents.length;
          } else if (caseData.documents.length > lastKnownEntryCount) {
            const newEntries = caseData.documents.slice(lastKnownEntryCount);
            callback(newEntries);
            lastKnownEntryCount = caseData.documents.length;
          }
        }
      } catch (error) {
        console.error('[PACER] Monitor error:', error);
      }

      // Check every 10 minutes
      setTimeout(checkForUpdates, 10 * 60 * 1000);
    };

    // Start monitoring
    checkForUpdates();

    // Return stop function
    return () => {
      monitoring = false;
    };
  }

  /**
   * Estimate PACER fees for a case
   */
  estimateFees(caseNumber: string): Promise<{
    estimatedPages: number;
    estimatedCost: number;
    note: string;
  }> {
    // This would require fetching the case first to count documents
    // For now, return a placeholder estimate
    return Promise.resolve({
      estimatedPages: 50,
      estimatedCost: 5.00,
      note: 'Estimate based on average case. Actual fees may vary. First 30 pages per quarter are free.'
    });
  }
}
