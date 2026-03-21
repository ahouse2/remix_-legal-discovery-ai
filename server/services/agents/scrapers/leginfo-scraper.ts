/**
 * LegInfo Scraper Agent
 * Scrapes California statutory law from LegInfo.legislature.ca.gov
 * Access to California Codes, Constitution, and legislative information
 */
import { Browser } from 'playwright';

export interface CaliforniaCode {
  id: string;
  code: string; // e.g., "FAM", "CIV", "PEN"
  section: string; // e.g., "3020"
  fullSectionNumber: string; // e.g., "FAM 3020"
  text: string;
  subdivision?: string; // e.g., "(a)", "(b)"
  history?: string; // Legislative history
  effectiveDate?: string;
  relatedSections?: string[];
  topics?: string[];
}

export class LegInfoScraper {
  private baseUrl = 'https://leginfo.legislature.ca.gov';
  private browser: Browser | null = null;

  /**
   * Initialize browser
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
   * Get section by code and number
   */
  async getSection(code: string, section: string): Promise<CaliforniaCode | null> {
    const browser = await this.getBrowser();
    const page = await browser.newPage();

    try {
      // Navigate to the specific code section
      const url = `${this.baseUrl}/faces/codes/caicon.xhtml?code=${code}&section=${section}`;
      await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });

      // Wait for content to load
      await page.waitForSelector('.section-content', { timeout: 10000 });

      const sectionData = await page.evaluate((codeName: string) => {
        const extractText = (selector: string) => 
          document.querySelector(selector)?.textContent?.trim() || '';

        // Extract section text with subdivisions
        const extractSubdivisions = () => {
          const subdivisions: string[] = [];
          document.querySelectorAll('.subdivision').forEach((sub: any) => {
            subdivisions.push(sub.textContent?.trim() || '');
          });
          return subdivisions;
        };

        // Extract history notes
        const history = extractText('.history-notes');

        // Extract related sections
        const relatedSections: string[] = [];
        document.querySelectorAll('.cross-reference a').forEach((link: any) => {
          relatedSections.push(link.textContent?.trim() || '');
        });

        return {
          code: codeName,
          section: extractText('.section-number'),
          fullSectionNumber: extractText('.section-header'),
          text: extractText('.section-text'),
          subdivisions: extractSubdivisions(),
          history: history || undefined,
          effectiveDate: extractText('.effective-date') || undefined,
          relatedSections
        };
      }, code);

      return {
        ...sectionData,
        id: `leg-${code}-${section}`,
        subdivision: sectionData.subdivisions?.[0],
        topics: this.extractTopics(sectionData.text)
      };
    } catch (error: any) {
      console.error('[LegInfo] Failed to fetch section:', error.message);
      return null;
    } finally {
      await page.close();
    }
  }

  /**
   * Search code sections by keyword
   */
  async searchByKeyword(keyword: string, options?: {
    code?: string;
    limit?: number;
  }): Promise<CaliforniaCode[]> {
    const browser = await this.getBrowser();
    const page = await browser.newPage();

    try {
      // Navigate to search page
      await page.goto(`${this.baseUrl}/faces/search.xhtml`, {
        waitUntil: 'networkidle',
        timeout: 30000
      });

      // Fill search form
      await page.fill('input[name="searchQuery"]', keyword);
      
      if (options?.code) {
        await page.selectOption('select[name="codeFilter"]', options.code);
      }

      // Submit search
      await page.click('button[type="submit"]');
      await page.waitForSelector('.search-results', { timeout: 10000 });

      // Extract results
      const results = await page.$$eval('.result-item', (items) =>
        items.map((item: any) => ({
          code: item.querySelector('.code')?.textContent?.trim() || '',
          section: item.querySelector('.section')?.textContent?.trim() || '',
          snippet: item.querySelector('.snippet')?.textContent?.trim() || ''
        }))
      );

      // Fetch full text for top results
      const detailedResults: CaliforniaCode[] = [];
      for (const result of results.slice(0, options?.limit || 10)) {
        const fullSection = await this.getSection(result.code, result.section);
        if (fullSection) {
          detailedResults.push(fullSection);
        }
      }

      return detailedResults;
    } catch (error: any) {
      console.error('[LegInfo] Keyword search failed:', error.message);
      return [];
    } finally {
      await page.close();
    }
  }

  /**
   * Get all sections in a code
   */
  async getCodeSections(code: string): Promise<CaliforniaCode[]> {
    const browser = await this.getBrowser();
    const page = await browser.newPage();

    try {
      await page.goto(`${this.baseUrl}/faces/codes/${code.toLowerCase()}.xhtml`, {
        waitUntil: 'networkidle',
        timeout: 30000
      });

      // Extract section list
      const sections = await page.$$eval('.section-link a', (items) =>
        items.map((item: any) => ({
          section: item.textContent?.trim() || '',
          href: item.getAttribute('href') || ''
        }))
      );

      // Fetch each section (rate limited)
      const results: CaliforniaCode[] = [];
      for (const section of sections.slice(0, 50)) { // Limit to prevent timeout
        const fullSection = await this.getSection(code, section.section);
        if (fullSection) {
          results.push(fullSection);
        }
        await new Promise(resolve => setTimeout(resolve, 200)); // Rate limiting
      }

      return results;
    } catch (error: any) {
      console.error('[LegInfo] Code sections fetch failed:', error.message);
      return [];
    } finally {
      await page.close();
    }
  }

  /**
   * Search by citation format (e.g., "Fam. Code § 3020")
   */
  async searchByCitation(citation: string): Promise<CaliforniaCode | null> {
    // Parse citation formats
    const patterns = [
      /([A-Z]{2,})\.?\s+(?:Code|Const\.?)\s+§+\s*(\d+[a-zA-Z0-9.-]*)/i,
      /([A-Z]{2,})\s+(\d+[a-zA-Z0-9.-]*)/i
    ];

    for (const pattern of patterns) {
      const match = citation.match(pattern);
      if (match) {
        const codeMap: Record<string, string> = {
          'FAM': 'FAM', 'Family': 'FAM',
          'CIV': 'CIV', 'Civil': 'CIV',
          'PEN': 'PEN', 'Penal': 'PEN',
          'CCP': 'CCP', 'Code Civ. Proc.': 'CCP',
          'CORP': 'CORP', 'Corporations': 'CORP',
          'EDUC': 'EDUC', 'Education': 'EDUC',
          'FISH': 'FISH', 'Fish and Game': 'FISH',
          'GOV': 'GOV', 'Government': 'GOV',
          'INS': 'INS', 'Insurance': 'INS',
          'LAB': 'LAB', 'Labor': 'LAB',
          'PROB': 'PROB', 'Probate': 'PROB',
          'REV': 'REV', 'Revenue': 'REV',
          'VEH': 'VEH', 'Vehicle': 'VEH',
          'WELF': 'WELF', 'Welfare': 'WELF'
        };

        let code = match[1].toUpperCase();
        code = codeMap[code] || code;

        const section = match[2];
        return this.getSection(code, section);
      }
    }

    return null;
  }

  /**
   * Extract topics from section text
   */
  private extractTopics(text: string): string[] {
    const legalTopics = [
      'child custody', 'visitation', 'support', 'property division',
      'domestic violence', 'restraining order', 'paternity', 'adoption',
      'contract', 'liability', 'damages', 'negligence', 'fraud',
      'criminal', 'misdemeanor', 'felony', 'sentencing',
      'evidence', 'hearsay', 'privilege', 'discovery',
      'procedure', 'jurisdiction', 'venue', 'standing'
    ];

    const lowerText = text.toLowerCase();
    return legalTopics.filter(topic => lowerText.includes(topic));
  }

  /**
   * Find related statutes
   */
  async findRelatedStatutes(section: CaliforniaCode): Promise<CaliforniaCode[]> {
    const related: CaliforniaCode[] = [];

    // Check cross-references in the section
    if (section.relatedSections) {
      for (const ref of section.relatedSections) {
        const parsed = ref.match(/([A-Z]{2,})\s+(\d+)/);
        if (parsed) {
          const relatedSection = await this.getSection(parsed[1], parsed[2]);
          if (relatedSection) {
            related.push(relatedSection);
          }
        }
      }
    }

    // Also search by topics
    if (section.topics && section.topics.length > 0) {
      const topicResults = await this.searchByKeyword(section.topics[0], {
        code: section.code,
        limit: 3
      });
      related.push(...topicResults.filter(r => r.fullSectionNumber !== section.fullSectionNumber));
    }

    return related.slice(0, 5);
  }

  /**
   * Get legislative history for a section
   */
  async getLegislativeHistory(code: string, section: string): Promise<Array<{
    year: string;
    chapter: string;
    description: string;
  }>> {
    const sectionData = await this.getSection(code, section);
    if (!sectionData?.history) return [];

    // Parse history text into structured format
    const historyEntries: Array<{ year: string; chapter: string; description: string }> = [];
    const lines = sectionData.history.split(';');

    for (const line of lines) {
      const match = line.match(/(\d{4}),\s+Ch\.\s*(\d+)\s*\(([^)]+)\)/);
      if (match) {
        historyEntries.push({
          year: match[1],
          chapter: match[2],
          description: match[3].trim()
        });
      }
    }

    return historyEntries;
  }
}
