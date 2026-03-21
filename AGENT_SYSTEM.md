# Legal Discovery AI - Multi-Agent System

## Overview

The Legal Discovery AI application now includes a comprehensive multi-agent architecture with:

1. **Agent Memory System** - Three types of memory (episodic, semantic, procedural) with vector-based retrieval
2. **Specialized Scraping Agents** - Four legal research scrapers for comprehensive case law and statutory research
3. **Legal Research Agent** - Unified agent coordinating all scrapers with memory integration
4. **Parallel Processing Workers** - Configurable worker pool for concurrent file processing

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Legal Research Agent                      │
│  (Coordinates all scraping agents + memory system)           │
└──────────────┬──────────────────────────────────────────────┘
               │
    ┌──────────┼──────────┬──────────┬──────────────┐
    │          │          │          │              │
┌───▼───┐  ┌───▼───┐  ┌───▼───┐  ┌───▼────┐  ┌────▼────┐
│Court  │  │Judy   │  │LegInfo│  │PACER   │  │Memory   │
│Listener│  │Records│  │       │  │        │  │System   │
└───────┘  └───────┘  └───────┘  └────────┘  └─────────┘
```

## Components

### 1. Agent Memory System

Location: `server/services/memory/`

**Three Memory Types:**
- **Episodic Memory**: Specific events (e.g., "File X was processed on date Y")
- **Semantic Memory**: General knowledge (e.g., "California Family Code § 3020 defines best interest of child")
- **Procedural Memory**: How-to knowledge (e.g., "How to extract entities from legal documents")

**Features:**
- Vector-based similarity search using embeddings
- Automatic memory consolidation to prevent duplication
- Decay mechanism implementing Ebbinghaus forgetting curve
- Working memory retrieval for active case context

**API:**
```typescript
import { AgentMemorySystem } from './server/services/memory/agent-memory-system.js';
import { VectorStore } from './server/services/memory/vector-store.js';

const db = getDb();
const vectorStore = new VectorStore(db);
const memory = new AgentMemorySystem(db, vectorStore);

// Form a memory
await memory.formMemory({
  type: 'semantic',
  content: 'California Family Code § 3020 defines the best interest of the child standard',
  metadata: {
    caseId: 'case-123',
    source: 'leginfo',
    timestamp: new Date().toISOString(),
    tags: ['family-law', 'child-custody']
  }
});

// Retrieve memories
const memories = await memory.retrieveMemories({
  text: 'child custody standards',
  caseId: 'case-123',
  limit: 10
});

// Get working memory for active case
const workingMemory = await memory.getWorkingMemory('case-123', 20);
```

### 2. Scraping Agents

Location: `server/services/agents/scrapers/`

#### CourtListener Scraper
- **Purpose**: Federal and state case law database
- **Requires**: `COURT_LISTENER_API_KEY` environment variable
- **Features**:
  - Search cases by query
  - Search by citation
  - Fetch full opinions
  - Find citing cases
  - Generate embeddings for semantic search

```typescript
import { CourtListenerScraper } from './server/services/agents/scrapers/courtlistener-scraper.js';

const scraper = new CourtListenerScraper();

// Search for cases
const cases = await scraper.searchCases('child custody', {
  court: 'california',
  limit: 10
});

// Enrich case with opinion and embedding
const enrichedCase = await scraper.enrichCase(cases[0]);
```

#### JudyRecords Scraper
- **Purpose**: California state court records
- **Requires**: Playwright for web scraping
- **Features**:
  - Search by party name
  - Search by case number
  - Get case details and docket entries
  - Monitor cases for updates
  - Get recent filings by court

```typescript
import { JudyRecordsScraper } from './server/services/agents/scrapers/judyrecords-scraper.js';

const scraper = new JudyRecordsScraper();

// Search by party name
const cases = await scraper.searchByPartyName('Smith', {
  county: 'Los Angeles',
  limit: 10
});

// Get case details
const caseDetails = await scraper.getCaseDetails('20STCV12345', 'Los Angeles');
```

#### LegInfo Scraper
- **Purpose**: California statutory law (codes and constitution)
- **Features**:
  - Get specific code sections
  - Search by keyword
  - Search by citation (e.g., "Fam. Code § 3020")
  - Extract topics and related statutes
  - Get legislative history

```typescript
import { LegInfoScraper } from './server/services/agents/scrapers/leginfo-scraper.js';

const scraper = new LegInfoScraper();

// Get specific section
const section = await scraper.getSection('FAM', '3020');

// Search by keyword
const sections = await scraper.searchByKeyword('child custody best interest', {
  code: 'FAM',
  limit: 10
});

// Search by citation
const statute = await scraper.searchByCitation('Fam. Code § 3020');
```

#### PACER Scraper
- **Purpose**: Federal court documents
- **Requires**: `PACER_USERNAME` and `PACER_PASSWORD` environment variables
- **Note**: PACER charges $0.10/page (first 30 pages per quarter are free)
- **Features**:
  - Search federal cases by party name
  - Get case details and docket entries
  - Download documents (incurs fees)
  - Monitor dockets for new entries
  - Estimate fees

```typescript
import { PacerScraper } from './server/services/agents/scrapers/pacer-scraper.js';

const scraper = new PacerScraper();

// Search federal cases
const cases = await scraper.searchByPartyName('Apple Inc.', {
  court: '9th Circuit',
  caseType: 'civil',
  limit: 10
});

// Get case details
const caseDetails = await scraper.getCaseDetails('3:20-cv-01234', 'N.D. Cal.');
```

### 3. Legal Research Agent

Location: `server/services/agents/legal-research-agent.ts`

**Unified agent that coordinates all scrapers:**

```typescript
import { LegalResearchAgent } from './server/services/agents/index.js';

const agent = new LegalResearchAgent();

// Initialize with memory system
await agent.initializeWithMemory(db, vectorStore);

// Execute comprehensive research
const result = await agent.research({
  query: 'child custody best interest factors',
  sources: ['courtlistener', 'leginfo'],
  jurisdiction: 'California',
  caseType: 'family',
  limit: 20
});

console.log(result.summary);
console.log(result.citations);
console.log(result.relatedTopics);
```

### 4. API Endpoints

#### POST /api/research-agent/query
Execute comprehensive legal research across multiple sources.

**Request:**
```json
{
  "query": "child custody best interest factors",
  "sources": ["courtlistener", "leginfo"],
  "jurisdiction": "California",
  "caseType": "family",
  "limit": 20
}
```

**Response:**
```json
{
  "query": "child custody best interest factors",
  "sources": [
    {
      "source": "courtlistener",
      "results": [...],
      "count": 15
    },
    {
      "source": "leginfo",
      "results": [...],
      "count": 8
    }
  ],
  "summary": "Research Query: \"child custody best interest factors\"...\n...",
  "citations": ["2020 COA 123", "FAM 3020"],
  "relatedTopics": ["child custody", "best interest", "visitation"],
  "timestamp": "2026-03-17T22:00:00.000Z"
}
```

#### POST /api/research-agent/similar-cases
Find similar cases using semantic search and memory retrieval.

**Request:**
```json
{
  "caseDescription": "Father seeking primary custody due to mother's relocation",
  "limit": 5
}
```

#### POST /api/research-agent/extract-citations
Extract legal citations from text.

**Request:**
```json
{
  "text": "As established in Smith v. Jones, 123 F.3d 456 (9th Cir. 2020), and under Cal. Fam. Code § 3020..."
}
```

#### GET /api/research-agent/status
Get agent status and memory statistics.

#### GET /api/research-agent/sources
Get available research sources and their enabled status.

## Configuration

### Environment Variables

Add to `.env`:

```env
# CourtListener API (required for case law research)
COURT_LISTENER_API_KEY="your-api-key-here"

# PACER (optional, for federal court documents)
PACER_USERNAME="your-pacer-username"
PACER_PASSWORD="your-pacer-password"

# Parallel processing workers
MAX_CONCURRENT_WORKERS="5"

# LLM provider for embeddings
LLM_PROVIDER="gemini"  # or "openrouter" or "ollama"
GEMINI_API_KEY="your-gemini-api-key"
OPENROUTER_API_KEY="your-openrouter-api-key"
```

## Usage Examples

### Example 1: Research Case Law

```bash
curl -X POST http://localhost:3000/api/research-agent/query \
  -H "Content-Type: application/json" \
  -d '{
    "query": "domestic violence restraining order evidence standards",
    "sources": ["courtlistener"],
    "jurisdiction": "California",
    "limit": 10
  }'
```

### Example 2: Search Statutes

```bash
curl -X POST http://localhost:3000/api/research-agent/query \
  -H "Content-Type: application/json" \
  -d '{
    "query": "property division community property",
    "sources": ["leginfo"],
    "limit": 15
  }'
```

### Example 3: Multi-Source Research

```bash
curl -X POST http://localhost:3000/api/research-agent/query \
  -H "Content-Type: application/json" \
  -d '{
    "query": "paternity establishment genetic testing",
    "sources": ["courtlistener", "leginfo", "judyrecords"],
    "jurisdiction": "California",
    "caseType": "family",
    "limit": 20
  }'
```

### Example 4: Find Similar Cases

```bash
curl -X POST http://localhost:3000/api/research-agent/similar-cases \
  -H "Content-Type: application/json" \
  -d '{
    "caseDescription": "Mother petitioned to relocate with minor children to another state, father objected citing best interest of children",
    "limit": 5
  }'
```

## Performance Considerations

### Parallel Processing
- Default: 5 concurrent workers
- Adjust via `MAX_CONCURRENT_WORKERS` (1-20)
- Monitor at `/api/workers/status`

### Memory System
- Vector search is optimized with metadata filtering first
- Memory consolidation runs daily to prevent duplication
- Memory decay runs weekly (5% reduction for unused memories)

### Rate Limiting
- CourtListener: API rate limits apply (check their docs)
- JudyRecords/LegInfo: Web scraping with delays (200ms between requests)
- PACER: Per-page fees apply

## Monitoring

Check agent system status:
```bash
curl http://localhost:3000/api/research-agent/status
```

Check available sources:
```bash
curl http://localhost:3000/api/research-agent/sources
```

Check parallel workers:
```bash
curl http://localhost:3000/api/workers/status
```

## Future Enhancements

1. **LangGraph Integration**: Stateful agent workflows with checkpointing
2. **CrewAI Integration**: Multi-agent crew orchestration for complex tasks
3. **Additional Scrapers**: 
   - Justia case law scraper
   - Google Scholar case law scraper
   - State-specific court record scrapers
4. **Advanced Memory Features**:
   - Memory palaces for case organization
   - Cross-case memory linking
   - Automated memory importance scoring

## Troubleshooting

### CourtListener returning empty results
- Verify `COURT_LISTENER_API_KEY` is correct
- Check API key has proper permissions
- Ensure query terms are specific enough

### PACER authentication failing
- Verify credentials in `.env`
- Note: PACER requires separate account registration
- Be aware of usage fees

### Memory system not initializing
- Check that SQLite database is accessible
- Verify `better-sqlite3` is installed
- Check console for initialization errors

### Web scraping timeouts
- Increase timeout values in scraper configuration
- Ensure network connectivity to target sites
- Some sites may have anti-bot measures

## Credits

Built with inspiration from:
- Cognitive science memory models (episodic/semantic/procedural)
- Ebbinghaus forgetting curve
- LangChain and LlamaIndex agent patterns
- CrewAI multi-agent orchestration
