# Autonomy Engine Quick Reference

## API Endpoints

### Get Status
```bash
curl http://localhost:3000/api/autonomy/status
```

### Trigger Convergence Now
```bash
curl -X POST http://localhost:3000/api/autonomy/convergence/trigger
```

### Generate Timeline Now
```bash
curl -X POST http://localhost:3000/api/autonomy/timeline/generate \
  -H "Content-Type: application/json" \
  -d '{"caseId": "your-case-id"}'
```

### Queue Event (Testing)
```bash
curl -X POST http://localhost:3000/api/autonomy/event \
  -H "Content-Type: application/json" \
  -d '{
    "type": "document_uploaded",
    "data": { "fileId": "test-123", "caseId": "case-456" }
  }'
```

### Update Configuration
```bash
curl -X POST http://localhost:3000/api/autonomy/config \
  -H "Content-Type: application/json" \
  -d '{
    "autoRunConvergence": true,
    "convergenceIntervalMinutes": 5,
    "autoScrapeCitations": true,
    "autoGenerateTimelines": true,
    "refreshIntervalSeconds": 30
  }'
```

## React Hooks

### Basic Auto-Refresh
```typescript
import { useAutoRefresh } from '@/hooks/useAutoRefresh';

const { isRefreshing, lastRefreshedAt, manualRefresh } = useAutoRefresh(
  async () => { /* your refresh logic */ },
  { interval: 30000, enabled: true }
);
```

### Auto-Refresh with Data Fetching
```typescript
import { useServerAutoRefresh } from '@/hooks/useAutoRefresh';

const { data, isLoading, isRefreshing, error } = useServerAutoRefresh(
  '/api/timeline',
  { interval: 30000 }
);
```

## Event Types

| Event Type | Triggers When | Action |
|------------|---------------|--------|
| `document_uploaded` | User uploads file | Wait for processing → Generate timeline |
| `event_extracted` | AI extracts events | Trigger legal theory research |
| `citation_missing` | Citation detected but not found | Queue high-priority scrape |
| `legal_theory_detected` | Legal theory identified | Comprehensive research |
| `graph_updated` | Knowledge graph changes | Regenerate timelines |

## Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `autoRunConvergence` | boolean | true | Run entity resolution periodically |
| `convergenceIntervalMinutes` | number | 5 | Minutes between convergence runs |
| `autoScrapeCitations` | boolean | true | Auto-scrape missing citations |
| `autoGenerateTimelines` | boolean | true | Generate timelines on upload |
| `autoDetectGaps` | boolean | true | Detect citation gaps |
| `refreshIntervalSeconds` | number | 30 | UI auto-refresh interval |

## Logs to Watch For

### Startup
```
[Autonomy] Starting autonomy engine...
[Autonomy] Configuration loaded: { ... }
[Autonomy] Autonomy engine started
```

### Document Upload
```
[Autonomy] Processing event: document_uploaded
[Autonomy] Waiting for processing completion...
[Autonomy] Triggering timeline generation...
```

### Citation Detection
```
[Autonomy] Detected missing citation: Smith v. Jones
[Autonomy] Queueing high-priority scrape task
[Scraper] Searching CourtListener for citation...
```

### Convergence Loop
```
[Convergence] Running initial convergence sweep...
[Convergence] Running entity resolution...
[Convergence] Running relationship inference...
[Convergence] Sweep completed: { entitiesResolved: X, relationshipsInferred: Y }
```

## Testing Autonomous Behavior

### Test 1: Document → Timeline
1. Upload a document
2. Wait ~10 seconds
3. Check `/api/timeline/suggested`
4. Should see new timeline suggestions

### Test 2: Citation → Scrape
1. Process document with citations
2. Watch logs for "Detected missing citation"
3. Check `/api/scraper/status`
4. Should see scrape task queued

### Test 3: Legal Theory → Research
1. Extract legal theory from document
2. Watch logs for "Legal theory detected"
3. Check scraper status
4. Should see comprehensive research triggered

## Performance Metrics

- **Event Processing**: < 2s latency
- **Timeline Generation**: 500ms-2s per 100 events
- **Convergence**: 1-5 minutes total
- **Auto-Refresh**: ~50ms per 30s
- **Memory**: ~10MB base + queue

## Troubleshooting

### Autonomy Not Starting
Check server logs for:
```
[Autonomy] Starting autonomy engine...
```
If missing, verify `server.ts` imports and calls `startAutonomyEngine()`

### Events Not Processing
Check queue status:
```bash
curl http://localhost:3000/api/autonomy/status
```
Look for `queueLength` and `isProcessing` fields

### Timeline Not Generating
Verify configuration:
```bash
curl http://localhost:3000/api/autonomy/status | jq '.config.autoGenerateTimelines'
```
Should return `true`

### Auto-Refresh Not Working
Check hook usage in component:
```typescript
// Ensure enabled: true
useAutoRefresh(refreshFn, { enabled: true, interval: 30000 })
```

## Files Reference

- **Controller**: `server/services/autonomy/autonomy-controller.ts`
- **Routes**: `server/routes/autonomy.ts`
- **Hooks**: `src/hooks/useAutoRefresh.ts`
- **Documentation**: `PHASE4_AUTONOMY_SUMMARY.md`
