/**
 * JudyRecords Scraper Agent
 * Scrapes California court records from JudyRecords.com
 * Note: Requires web scraping as no official API exists
 */
import { Browser } from 'playwright';

export interface JudyRecordsCase {
  id: string;
  caseNumber: string;
  caseType: string;
  filingDate: string;
  status: string;
  court: string;
  county: string;
  parties: Array<{ name: string; role: string; type: 'plaintiff' | 'defendant' | 'other' }>;
  events: Array<{ date: string; description: string; type?: string }>;
  documents?: Array<{ id: string; name: string; date: string; type?: string }>;
  judges?: string[];
  attorneys?: string[];
}

export class JudyRecordsScraper {
  private browser: Browser | null = null;

  constructor() {
    // Lazy browser initialization
  }

  /**
   * Initialize Playwright browser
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
   * Close browser
   */
  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  /**
   * Search cases by party name
   */
  async searchByPartyName(name: string, options?: {
    county?: string;
    caseType?: string;
    limit?: number;
  }): Promise<JudyRecordsCase[]> {
    const browser = await this.getBrowser();
    const page = await browser.newPage();

    try {
      // Navigate to search page
      await page.goto('https://www.judyrecords.com/search', {
        waitUntil: 'networkidle',
        timeout: 30000
      });

      // Fill search form
      await page.fill('input[name="party_name"]', name);
      
      if (options?.county) {
        await page.selectOption('select[name="county"]', options.county);
      }

      if (options?.caseType) {
        await page.selectOption('select[name="case_type"]', options.caseType);
      }

      // Submit search
      await page.click('button[type="submit"]');
      await page.waitForSelector('.case-results', { timeout: 10000 });

      // Extract results
      const results = await page.$$eval('.case-result-item', (items) => 
        items.map((item: any) => ({
          caseNumber: item.querySelector('.case-number')?.textContent?.trim() || '',
          caseType: item.querySelector('.case-type')?.textContent?.trim() || '',
          filingDate: item.querySelector('.filing-date')?.textContent?.trim() || '',
          status: item.querySelector('.status')?.textContent?.trim() || '',
          court: item.querySelector('.court')?.textContent?.trim() || '',
          county: item.querySelector('.county')?.textContent?.trim() || '',
          parties: []
        }))
      );

      return results.slice(0, options?.limit || 10).map((result: any, index: number) => ({
        ...result,
        id: `jr-${Date.now()}-${index}`
      }));
    } catch (error: any) {
      console.error('[JudyRecords] Search failed:', error.message);
      return [];
    } finally {
      await page.close();
    }
  }

  /**
   * Get case details by case number
   */
  async getCaseDetails(caseNumber: string, county: string): Promise<JudyRecordsCase | null> {
    const browser = await this.getBrowser();
    const page = await browser.newPage();

    try {
      await page.goto(`https://www.judyrecords.com/case/${encodeURIComponent(caseNumber)}`, {
        waitUntil: 'networkidle',
        timeout: 30000
      });

      // Wait for case details to load
      await page.waitForSelector('.case-header', { timeout: 10000 });

      // Extract case information
      const caseData = await page.evaluate(() => {
        const extractText = (selector: string) => 
          document.querySelector(selector)?.textContent?.trim() || '';

        const extractParties = () => {
          const parties: any[] = [];
          document.querySelectorAll('.party-row').forEach((row: any) => {
            parties.push({
              name: row.querySelector('.party-name')?.textContent?.trim() || '',
              role: row.querySelector('.party-role')?.textContent?.trim() || '',
              type: row.querySelector('.party-type')?.dataset?.type || 'other'
            });
          });
          return parties;
        };

        const extractEvents = () => {
          const events: any[] = [];
          document.querySelectorAll('.docket-event').forEach((event: any) => {
            events.push({
              date: event.querySelector('.event-date')?.textContent?.trim() || '',
              description: event.querySelector('.event-desc')?.textContent?.trim() || '',
              type: event.querySelector('.event-type')?.textContent?.trim() || undefined
            });
          });
          return events;
        };

        const extractDocuments = () => {
          const docs: any[] = [];
          document.querySelectorAll('.document-row').forEach((doc: any) => {
            docs.push({
              id: doc.dataset?.id || '',
              name: doc.querySelector('.doc-name')?.textContent?.trim() || '',
              date: doc.querySelector('.doc-date')?.textContent?.trim() || '',
              type: doc.querySelector('.doc-type')?.textContent?.trim() || undefined
            });
          });
          return docs;
        };

        return {
          caseNumber: extractText('.case-number'),
          caseType: extractText('.case-type'),
          filingDate: extractText('.filing-date'),
          status: extractText('.case-status'),
          court: extractText('.court-name'),
          county: extractText('.county-name'),
          parties: extractParties(),
          events: extractEvents(),
          documents: extractDocuments(),
          judges: extractText('.judge-names')?.split(', ') || [],
          attorneys: extractText('.attorney-names')?.split(', ') || []
        };
      });

      return {
        ...caseData,
        id: `jr-${Date.now()}`
      };
    } catch (error: any) {
      console.error('[JudyRecords] Failed to fetch case details:', error.message);
      return null;
    } finally {
      await page.close();
    }
  }

  /**
   * Search by case number
   */
  async searchByCaseNumber(caseNumber: string): Promise<JudyRecordsCase | null> {
    // Try to extract county from case number format
    const countyMatch = caseNumber.match(/^([A-Z]{2,3})-/);
    const county = countyMatch ? countyMatch[1] : undefined;

    if (!county) {
      console.error('[JudyRecords] Cannot determine county from case number');
      return null;
    }

    return this.getCaseDetails(caseNumber, county);
  }

  /**
   * Get recent filings for a court
   */
  async getRecentFilings(court: string, limit: number = 20): Promise<JudyRecordsCase[]> {
    const browser = await this.getBrowser();
    const page = await browser.newPage();

    try {
      await page.goto(`https://www.judyrecords.com/court/${encodeURIComponent(court)}/recent`, {
        waitUntil: 'networkidle',
        timeout: 30000
      });

      const results = await page.$$eval('.recent-filing', (items) =>
        items.map((item: any) => ({
          caseNumber: item.querySelector('.case-num')?.textContent?.trim() || '',
          caseType: item.querySelector('.type')?.textContent?.trim() || '',
          filingDate: item.querySelector('.date')?.textContent?.trim() || '',
          parties: [],
          events: []
        }))
      );

      return results.slice(0, limit).map((result: any, index: number) => ({
        ...result,
        id: `jr-recent-${Date.now()}-${index}`,
        status: 'pending',
        court,
        county: ''
      }));
    } catch (error: any) {
      console.error('[JudyRecords] Recent filings fetch failed:', error.message);
      return [];
    } finally {
      await page.close();
    }
  }

  /**
   * Monitor case for updates
   */
  async monitorCase(caseNumber: string, callback: (updates: any[]) => void): Promise<() => void> {
    let lastKnownState: string | null = null;
    let monitoring = true;

    const checkForUpdates = async () => {
      if (!monitoring) return;

      try {
        const caseData = await this.getCaseDetails(caseNumber, '');
        if (caseData) {
          const currentState = JSON.stringify(caseData.events);
          if (currentState !== lastKnownState) {
            const newEvents = caseData.events.filter(
              e => !lastKnownState?.includes(e.date + e.description)
            );
            if (newEvents.length > 0) {
              callback(newEvents);
            }
            lastKnownState = currentState;
          }
        }
      } catch (error) {
        console.error('[JudyRecords] Monitor error:', error);
      }

      // Check every 5 minutes
      setTimeout(checkForUpdates, 5 * 60 * 1000);
    };

    // Start monitoring
    checkForUpdates();

    // Return stop function
    return () => {
      monitoring = false;
    };
  }
}
