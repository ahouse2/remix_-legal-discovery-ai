# Using the Legal Discovery AI Agent System

## Quick Start

The Legal Discovery AI application now includes a powerful multi-agent system for comprehensive legal research. Here's how to use it:

### 1. Configure Environment

Add these keys to your `.env` file:

```bash
# Required for case law research
COURT_LISTENER_API_KEY="your-api-key-here"

# Optional for federal court documents
PACER_USERNAME="your-pacer-username"
PACER_PASSWORD="your-pacer-password"

# For embeddings and semantic search (already configured)
GEMINI_API_KEY="your-gemini-api-key"
```

### 2. Start the Server

```bash
npm run dev
```

You should see:
```
🤖 MULTI-AGENT SYSTEM ENABLED
   Agents: Legal Research Agent with Memory System
   Scrapers: CourtListener, JudyRecords, LegInfo, PACER
   Endpoint: POST /api/research-agent/query
```

## Usage Examples

### Example 1: Basic Legal Research Query

**Using curl:**
```bash
curl -X POST http://localhost:3000/api/research-agent/query \
  -H "Content-Type: application/json" \
  -d '{
    "query": "child custody best interest factors",
    "sources": ["courtlistener", "leginfo"],
    "jurisdiction": "California",
    "limit": 10
  }'
```

**Using JavaScript:**
```javascript
const response = await fetch('http://localhost:3000/api/research-agent/query', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    query: 'child custody best interest factors',
    sources: ['courtlistener', 'leginfo'],
    jurisdiction: 'California',
    limit: 10
  })
});

const result = await response.json();
console.log(result.summary);
console.log('Citations:', result.citations);
```

### Example 2: Search California Statutes Only

```bash
curl -X POST http://localhost:3000/api/research-agent/query \
  -H "Content-Type: application/json" \
  -d '{
    "query": "community property division",
    "sources": ["leginfo"],
    "limit": 15
  }'
```

### Example 3: Find Similar Cases

```bash
curl -X POST http://localhost:3000/api/research-agent/similar-cases \
  -H "Content-Type: application/json" \
  -d '{
    "caseDescription": "Mother seeking to relocate with children to another state, father objecting based on best interest of children"
  }'
```

### Example 4: Extract Citations from Text

```bash
curl -X POST http://localhost:3000/api/research-agent/extract-citations \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Under Cal. Fam. Code § 3020 and as held in Marriage of Burgess (1996) 13 Cal.4th 25, the court must consider..."
  }'
```

## Frontend Integration

To integrate the agent system into your React frontend:

### Create a Research Hook

```typescript
// src/hooks/useLegalResearch.ts
import { useState } from 'react';

export interface ResearchResult {
  query: string;
  sources: Array<{ source: string; results: any[]; count: number }>;
  summary: string;
  citations: string[];
  relatedTopics: string[];
}

export function useLegalResearch() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ResearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const research = async (query: {
    query: string;
    sources?: string[];
    jurisdiction?: string;
    limit?: number;
  }) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/research-agent/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(query)
      });

      if (!response.ok) throw new Error('Research failed');
      
      const data = await response.json();
      setResult(data);
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  return { research, loading, result, error };
}
```

### Use in Component

```typescript
// src/components/LegalResearchPanel.tsx
import { useLegalResearch } from '../hooks/useLegalResearch';

export function LegalResearchPanel() {
  const [query, setQuery] = useState('');
  const { research, loading, result, error } = useLegalResearch();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    research({
      query,
      sources: ['courtlistener', 'leginfo'],
      limit: 10
    });
  };

  return (
    <div className="p-4">
      <form onSubmit={handleSubmit}>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Enter legal research query..."
          className="w-full p-2 border rounded"
        />
        <button 
          type="submit" 
          disabled={loading}
          className="mt-2 px-4 py-2 bg-indigo-600 text-white rounded"
        >
          {loading ? 'Researching...' : 'Research'}
        </button>
      </form>

      {result && (
        <div className="mt-4">
          <h3 className="font-semibold">Summary</h3>
          <pre className="whitespace-pre-wrap text-sm bg-gray-50 p-3 rounded">
            {result.summary}
          </pre>

          {result.citations.length > 0 && (
            <>
              <h3 className="font-semibold mt-4">Citations</h3>
              <ul className="list-disc list-inside text-sm">
                {result.citations.map((cite, i) => (
                  <li key={i}>{cite}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {error && (
        <div className="mt-4 p-3 bg-red-50 text-red-700 rounded">
          Error: {error}
        </div>
      )}
    </div>
  );
}
```

## Programmatic Usage

For advanced usage in backend code:

```typescript
import { LegalResearchAgent } from './server/services/agents/index.js';
import { getDb } from './server/database/sqlite.js';
import { VectorStore } from './server/services/memory/vector-store.js';

// Initialize agent
const agent = new LegalResearchAgent();
const db = getDb();
const vectorStore = new VectorStore(db);
await agent.initializeWithMemory(db, vectorStore);

// Execute research
const result = await agent.research({
  query: 'domestic violence restraining order evidence standards',
  sources: ['courtlistener', 'leginfo'],
  jurisdiction: 'California',
  caseType: 'family',
  limit: 20
});

console.log(`Found ${result.sources.reduce((sum, s) => sum + s.count, 0)} total results`);
console.log(`Key citations: ${result.citations.slice(0, 5).join(', ')}`);

// Find similar cases from memory
const similarCases = await agent.findSimilarCases(
  'Father petitioning for custody modification due to changed circumstances',
  5
);

// Extract citations from document
const citations = await agent.extractCitations(documentText);
```

## Monitoring and Debugging

### Check Agent Status

```bash
curl http://localhost:3000/api/research-agent/status
```

Response:
```json
{
  "initialized": true,
  "memoryEnabled": true,
  "memoryStats": {
    "total": 42,
    "byType": {
      "episodic": { "count": 15, "avgImportance": 0.65 },
      "semantic": { "count": 20, "avgImportance": 0.72 },
      "procedural": { "count": 7, "avgImportance": 0.58 }
    },
    "byCase": {
      "case-123": 12,
      "case-456": 8
    }
  }
}
```

### Check Available Sources

```bash
curl http://localhost:3000/api/research-agent/sources
```

### View Logs

Check server console for detailed logs:
```
[LegalResearch] Starting research: child custody best interest factors
[CourtListener] Search completed: 15 results
[LegInfo] Search completed: 8 results
[Memory] Formed episodic memory: mem-1234567890-abc...
```

## Best Practices

### 1. Be Specific in Queries
```
❌ "custody"
✅ "child custody best interest factors California"
```

### 2. Use Multiple Sources
```javascript
{
  sources: ['courtlistener', 'leginfo', 'judyrecords']
}
```

### 3. Set Reasonable Limits
```javascript
{
  limit: 10  // Good default, max 50 recommended
}
```

### 4. Specify Jurisdiction
```javascript
{
  jurisdiction: 'California',
  caseType: 'family'
}
```

### 5. Use Memory for Active Cases
The agent automatically stores research queries in memory. Retrieve relevant memories for ongoing cases:

```typescript
const workingMemory = await memory.getWorkingMemory(caseId, 20);
```

## Performance Tips

### Parallel Processing
The agent executes searches across multiple sources in parallel. Typical response times:
- Single source: 1-3 seconds
- Two sources: 2-4 seconds
- All sources: 3-6 seconds

### Caching
Results are automatically cached in memory. Repeated queries return instantly.

### Rate Limiting
- CourtListener: Respects API rate limits
- Web scrapers: 200ms delay between requests
- PACER: Per-page fees apply ($0.10/page)

## Troubleshooting

### "CourtListener API key not configured"
Add `COURT_LISTENER_API_KEY` to your `.env` file

### "Memory system not initialized"
Check that SQLite database exists and is accessible

### "Web scraping timeout"
Increase timeout values or check network connectivity

### "No results found"
Try broader query terms or different sources

## Advanced Features

### Citation Gap Filling
The agent can identify missing citations in documents:

```typescript
const gaps = await agent.identifyCitationGaps(documentText);
```

### Case Law Updates
Monitor cases for new citations:

```typescript
const stopMonitoring = await agent.monitorCase(
  'Smith v. Jones',
  (newCitations) => {
    console.log('New citations:', newCitations);
  }
);
```

### Cross-Reference Finder
Find related statutes and cases:

```typescript
const related = await agent.findCrossReferences('FAM 3020');
```

## Next Steps

1. **Explore the API**: Try different query combinations
2. **Integrate with UI**: Add research panel to your workflow
3. **Build Custom Agents**: Extend the base scraper classes
4. **Enable Memory**: Let the agent learn from your research patterns

For more details, see [AGENT_SYSTEM.md](./AGENT_SYSTEM.md)
