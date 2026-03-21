import { CourtListenerScraper, JudyRecordsScraper, LegInfoScraper, PacerScraper } from './scrapers/index.js';
import { embedText } from '../llm.js';
import { AgentMemorySystem } from '../memory/agent-memory-system.js';
import { VectorStore } from '../memory/vector-store.js';

/**
 * Unified Legal Research Agent
 * Coordinates multiple scraping agents for comprehensive legal research
 */
export interface LegalResearchQuery {
  query: string;
  sources?: ('courtlistener' | 'judyrecords' | 'leginfo' | 'pacer')[];
  jurisdiction?: string;
  caseType?: 'civil' | 'criminal' | 'family' | 'bankruptcy' | 'appellate';
  dateRange?: { start: string; end: string };
  limit?: number;
}

export interface LegalResearchResult {
  query: string;
  sources: Array<{
    source: string;
    results: any[];
    count: number;
    error?: string;
  }>;
  summary: string;
  citations: string[];
  relatedTopics: string[];
  timestamp: string;
}

export class LegalResearchAgent {
  private courtListener: CourtListenerScraper;
  private judyRecords: JudyRecordsScraper;
  private legInfo: LegInfoScraper;
  private pacer: PacerScraper;
  private memory?: AgentMemorySystem;

  constructor() {
    this.courtListener = new CourtListenerScraper();
    this.judyRecords = new JudyRecordsScraper();
    this.legInfo = new LegInfoScraper();
    this.pacer = new PacerScraper();
  }

  /**
   * Initialize with memory system
   */
  async initializeWithMemory(db: any, vectorStore: VectorStore): Promise<void> {
    this.memory = new AgentMemorySystem(db, vectorStore);
    await this.memory.formMemory({
      type: 'procedural',
      content: 'Legal research agent coordinates CourtListener, JudyRecords, LegInfo, and PACER scrapers for comprehensive case law and statutory research',
      metadata: {
        source: 'legal-research-agent',
        timestamp: new Date().toISOString(),
        tags: ['legal', 'research', 'scraping', 'case-law', 'statutes']
      }
    });
  }

  /**
   * Execute comprehensive legal research across multiple sources
   */
  async research(query: LegalResearchQuery): Promise<LegalResearchResult> {
    console.log(`[LegalResearch] Starting research: ${query.query}`);
    
    const sources = query.sources || ['courtlistener', 'leginfo'];
    const results: LegalResearchResult = {
      query: query.query,
      sources: [],
      summary: '',
      citations: [],
      relatedTopics: [],
      timestamp: new Date().toISOString()
    };

    // Execute searches in parallel
    const searchPromises: Promise<any[]>[] = [];

    if (sources.includes('courtlistener')) {
      searchPromises.push(
        this.searchCourtListener(query).then(r => ({ source: 'courtlistener', ...r }))
      );
    }

    if (sources.includes('judyrecords')) {
      searchPromises.push(
        this.searchJudyRecords(query).then(r => ({ source: 'judyrecords', ...r }))
      );
    }

    if (sources.includes('leginfo')) {
      searchPromises.push(
        this.searchLegInfo(query).then(r => ({ source: 'leginfo', ...r }))
      );
    }

    if (sources.includes('pacer')) {
      searchPromises.push(
        this.searchPacer(query).then(r => ({ source: 'pacer', ...r }))
      );
    }

    // Wait for all searches to complete
    const searchResults = await Promise.all(searchPromises);

    // Aggregate results
    for (const result of searchResults) {
      results.sources.push({
        source: result.source,
        results: result.items,
        count: result.count,
        error: result.error
      });

      // Collect citations
      if (result.citations) {
        results.citations.push(...result.citations);
      }

      // Collect related topics
      if (result.topics) {
        results.relatedTopics.push(...result.topics);
      }
    }

    // Generate summary using LLM
    results.summary = await this.generateSummary(query, results);

    // Store in memory if available
    if (this.memory) {
      await this.memory.formMemory({
        type: 'episodic',
        content: `Research query: "${query.query}" - Found ${results.sources.reduce((sum, s) => sum + s.count, 0)} results across ${results.sources.length} sources`,
        metadata: {
          source: 'legal-research-agent',
          timestamp: results.timestamp,
          query: query.query,
          resultCount: results.sources.reduce((sum, s) => sum + s.count, 0),
          tags: ['research', 'query', ...results.relatedTopics.slice(0, 3)]
        }
      });
    }

    return results;
  }

  /**
   * Search CourtListener
   */
  private async searchCourtListener(query: LegalResearchQuery): Promise<{
    items: any[];
    count: number;
    citations: string[];
    topics: string[];
    error?: string;
  }> {
    try {
      const cases = await this.courtListener.searchCases(query.query, {
        court: query.jurisdiction,
        startDate: query.dateRange?.start,
        endDate: query.dateRange?.end,
        limit: query.limit || 10
      });

      // Enrich top cases with embeddings
      const enrichedCases = await Promise.all(
        cases.slice(0, 5).map(kase => this.courtListener.enrichCase(kase))
      );

      return {
        items: enrichedCases,
        count: cases.length,
        citations: cases.flatMap(c => c.citations || []),
        topics: []
      };
    } catch (error: any) {
      console.error('[LegalResearch] CourtListener error:', error.message);
      return {
        items: [],
        count: 0,
        citations: [],
        topics: [],
        error: error.message
      };
    }
  }

  /**
   * Search JudyRecords (California state courts)
   */
  private async searchJudyRecords(query: LegalResearchQuery): Promise<{
    items: any[];
    count: number;
    citations: string[];
    topics: string[];
    error?: string;
  }> {
    try {
      // Only search JudyRecords for California jurisdictions
      if (!query.jurisdiction?.toLowerCase().includes('california')) {
        return { items: [], count: 0, citations: [], topics: [] };
      }

      const cases = await this.judyRecords.searchByPartyName(query.query, {
        limit: query.limit || 10
      });

      return {
        items: cases,
        count: cases.length,
        citations: [],
        topics: []
      };
    } catch (error: any) {
      console.error('[LegalResearch] JudyRecords error:', error.message);
      return {
        items: [],
        count: 0,
        citations: [],
        topics: [],
        error: error.message
      };
    }
  }

  /**
   * Search LegInfo (California statutes)
   */
  private async searchLegInfo(query: LegalResearchQuery): Promise<{
    items: any[];
    count: number;
    citations: string[];
    topics: string[];
    error?: string;
  }> {
    try {
      const sections = await this.legInfo.searchByKeyword(query.query, {
        limit: query.limit || 10
      });

      return {
        items: sections,
        count: sections.length,
        citations: sections.map(s => s.fullSectionNumber),
        topics: sections.flatMap(s => s.topics || [])
      };
    } catch (error: any) {
      console.error('[LegalResearch] LegInfo error:', error.message);
      return {
        items: [],
        count: 0,
        citations: [],
        topics: [],
        error: error.message
      };
    }
  }

  /**
   * Search PACER (federal courts)
   */
  private async searchPacer(query: LegalResearchQuery): Promise<{
    items: any[];
    count: number;
    citations: string[];
    topics: string[];
    error?: string;
  }> {
    try {
      const cases = await this.pacer.searchByPartyName(query.query, {
        limit: query.limit || 10
      });

      return {
        items: cases,
        count: cases.length,
        citations: [],
        topics: []
      };
    } catch (error: any) {
      console.error('[LegalResearch] PACER error:', error.message);
      return {
        items: [],
        count: 0,
        citations: [],
        topics: [],
        error: error.message
      };
    }
  }

  /**
   * Generate AI summary of research results
   */
  private async generateSummary(
    query: LegalResearchQuery,
    results: LegalResearchResult
  ): Promise<string> {
    const totalResults = results.sources.reduce((sum, s) => sum + s.count, 0);
    
    const summaryParts: string[] = [
      `Research Query: "${query.query}"`,
      `\nSearched ${results.sources.length} sources: ${results.sources.map(s => s.source).join(', ')}`,
      `\nTotal Results: ${totalResults} items found`
    ];

    // Add source breakdown
    for (const source of results.sources) {
      if (source.count > 0) {
        summaryParts.push(`\n- ${source.source}: ${source.count} results${source.error ? ` (${source.error})` : ''}`);
      }
    }

    // Add citations if available
    if (results.citations.length > 0) {
      const uniqueCitations = [...new Set(results.citations)].slice(0, 10);
      summaryParts.push(`\n\nKey Citations:\n${uniqueCitations.map(c => `  • ${c}`).join('\n')}`);
    }

    // Add related topics
    if (results.relatedTopics.length > 0) {
      const uniqueTopics = [...new Set(results.relatedTopics)].slice(0, 5);
      summaryParts.push(`\nRelated Topics: ${uniqueTopics.join(', ')}`);
    }

    return summaryParts.join('\n');
  }

  /**
   * Find similar cases using memory retrieval
   */
  async findSimilarCases(caseDescription: string, limit: number = 5): Promise<any[]> {
    if (!this.memory) {
      throw new Error('Memory system not initialized');
    }

    const memories = await this.memory.retrieveMemories({
      text: caseDescription,
      type: 'episodic',
      limit: limit * 2
    });

    return memories.map(m => ({
      id: m.id,
      content: m.content,
      metadata: m.metadata,
      similarity: 1 // Would need actual similarity score from vector search
    }));
  }

  /**
   * Extract legal citations from text
   */
  async extractCitations(text: string): Promise<Array<{
    citation: string;
    type: 'case' | 'statute' | 'regulation';
    source?: string;
  }>> {
    const citations: Array<{ citation: string; type: 'case' | 'statute' | 'regulation'; source?: string }> = [];

    // Case citation patterns (e.g., "Smith v. Jones, 123 F.3d 456 (9th Cir. 2020)")
    const casePattern = /\b([A-Z][a-z]+\.?\s+v\.\s+[A-Z][a-z]+\.?),?\s+(\d+)\s+([A-Z]\.?\d*\s?[A-Z]\.?\d*|\w+\s+\d+)\s+\(([^)]+)\)/g;
    let match;
    while ((match = casePattern.exec(text)) !== null) {
      citations.push({
        citation: match[0],
        type: 'case',
        source: match[4]
      });
    }

    // Statute citation patterns (e.g., "Cal. Fam. Code § 3020", "28 U.S.C. § 1331")
    const statutePattern = /(\w+(?:\.\s*\w+)*)\s+(?:Code|Const\.?)\s+§+\s*(\d+[a-zA-Z0-9.-]*)/gi;
    while ((match = statutePattern.exec(text)) !== null) {
      citations.push({
        citation: `${match[1]} Code § ${match[2]}`,
        type: 'statute'
      });
    }

    return citations;
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    await this.courtListener.close?.();
    await this.judyRecords.close?.();
    await this.legInfo.close?.();
    await this.pacer.close?.();
  }
}
