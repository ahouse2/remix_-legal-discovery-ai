# Deployment Guide - Legal Discovery AI

This guide covers deploying Legal Discovery AI to production environments.

## Table of Contents

1. [Environment Configuration](#environment-configuration)
2. [Docker Deployment](#docker-deployment)
3. [Cloud Deployment](#cloud-deployment)
4. [Neo4j Setup](#neo4j-setup)
5. [Production Checklist](#production-checklist)

---

## Environment Configuration

### Required Environment Variables

Create a `.env` file in the project root:

```bash
# Neo4j Configuration (REQUIRED)
NEO4J_URI=neo4j+s://your-instance.databases.neo4j.io
NEO4J_USER=neo4j
NEO4J_PASSWORD=your-password-here

# LLM Provider (at least one required)
GOOGLE_API_KEY=your-google-api-key
OPENROUTER_API_KEY=your-openrouter-api-key
OLLAMA_BASE_URL=http://localhost:11434

# Application Settings
PORT=3000
NODE_ENV=production

# Optional: Single-user mode bypass
SINGLE_USER_MODE=true
DEFAULT_USER_ID=local-user
```

### Environment Variable Validation

The application uses Zod schema validation. Missing required variables will cause startup failure:

```typescript
// server/config/index.ts validates:
- NEO4J_URI (required)
- NEO4J_USER (required)
- NEO4J_PASSWORD (required)
- At least one LLM provider API key
```

---

## Docker Deployment

### Dockerfile

A multi-stage Dockerfile is provided for optimized builds:

```dockerfile
# Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
RUN npm run build

# Production stage
FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/package.json ./
COPY --from=builder /app/.env ./

EXPOSE 3000
CMD ["npm", "run", "serve"]
```

### Building Docker Image

```bash
# Build image
docker build -t legal-discovery-ai:latest .

# Run container
docker run -d \
  -p 3000:3000 \
  -e NEO4J_URI=neo4j+s://your-instance.databases.neo4j.io \
  -e NEO4J_USER=neo4j \
  -e NEO4J_PASSWORD=your-password \
  -e GOOGLE_API_KEY=your-key \
  --name legal-discovery \
  legal-discovery-ai:latest
```

### Docker Compose (with Neo4j)

Create `docker-compose.yml`:

```yaml
version: '3.8'

services:
  app:
    build: .
    ports:
      - "3000:3000"
    environment:
      - NEO4J_URI=neo4j://neo4j:7687
      - NEO4J_USER=neo4j
      - NEO4J_PASSWORD=neo4j-password
      - GOOGLE_API_KEY=${GOOGLE_API_KEY}
    depends_on:
      - neo4j
    volumes:
      - sqlite-data:/app/data

  neo4j:
    image: neo4j:5
    ports:
      - "7474:7474"
      - "7687:7687"
    environment:
      - NEO4J_AUTH=neo4j/neo4j-password
    volumes:
      - neo4j-data:/data

volumes:
  sqlite-data:
  neo4j-data:
```

Run with:
```bash
docker-compose up -d
```

---

## Cloud Deployment

### Vercel Deployment

Legal Discovery AI can be deployed to Vercel with serverless functions:

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel deploy --prod
```

**Note**: Neo4j Aura (cloud) is recommended over self-hosted for Vercel deployments.

### Railway Deployment

1. Connect GitHub repository to Railway
2. Add environment variables in Railway dashboard
3. Deploy automatically on push to main branch

Railway automatically detects Node.js apps and runs `npm run serve`.

### DigitalOcean App Platform

1. Create new app from GitHub repo
2. Configure build command: `npm run build`
3. Configure run command: `npm run serve`
4. Add environment variables
5. Deploy

---

## Neo4j Setup

### Neo4j Aura (Cloud - Recommended)

1. Visit https://console.neo4j.io
2. Create free database instance
3. Copy connection credentials:
   - URI: `neo4j+s://xxxxx.databases.neo4j.io`
   - User: `neo4j`
   - Password: (auto-generated)

4. Add to `.env`:
```bash
NEO4J_URI=neo4j+s://your-instance.databases.neo4j.io
NEO4J_USER=neo4j
NEO4J_PASSWORD=generated-password
```

### Self-Hosted Neo4j

```bash
# Docker installation
docker run -d \
  -p 7474:7474 -p 7687:7687 \
  -e NEO4J_AUTH=neo4j/your-password \
  -v neo4j-data:/data \
  neo4j:5
```

Update `.env`:
```bash
NEO4J_URI=neo4j://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=your-password
```

---

## Production Checklist

### Pre-Deployment

- [ ] All environment variables configured
- [ ] Neo4j database provisioned and accessible
- [ ] LLM provider API keys valid and billing enabled
- [ ] Tests passing (`npm test`)
- [ ] TypeScript compilation successful (`npm run lint`)
- [ ] Production build successful (`npm run build`)

### Security

- [ ] Strong passwords for all services
- [ ] API keys stored securely (not in git)
- [ ] HTTPS enabled for production domain
- [ ] CORS configured for allowed origins only
- [ ] Rate limiting enabled (if needed)

### Monitoring

- [ ] Health check endpoint monitored (`/api/health`)
- [ ] Error logging configured
- [ ] Performance monitoring setup
- [ ] Database backup strategy implemented

### Post-Deployment Verification

```bash
# Check health endpoint
curl https://your-domain.com/api/health

# Expected response:
{
  "status": "ok",
  "checks": {
    "sqlite": { "status": "ok" },
    "neo4j": { "status": "ok" },
    "llmProvider": { "status": "ok" },
    "swarm": { "status": "ok" },
    "convergence": { "status": "ok" }
  }
}
```

Test core functionality:
- [ ] File upload working
- [ ] Entity extraction completing
- [ ] Knowledge graph visualization loading
- [ ] Background services running (check logs)

---

## Troubleshooting

### Common Issues

#### Neo4j Connection Failed
```
Error: Could not connect to Neo4j at neo4j+s://...
```
**Solution**: Verify credentials in `.env`, check Neo4j instance status, ensure firewall allows connections.

#### LLM Provider Errors
```
API key should be set when using the Gemini API
```
**Solution**: Add `GOOGLE_API_KEY` or `OPENROUTER_API_KEY` to `.env`

#### Port Already in Use
```
Error: listen EADDRINUSE: address already in use :::3000
```
**Solution**: Change PORT in `.env` or stop process using port 3000

#### Convergence Engine Not Running
Check logs for Cypher errors. If graph is empty, convergence will show as "in progress" until entities exist.

---

## Performance Optimization

### Database Indexing

Add indexes to Neo4j for faster queries:

```cypher
CREATE INDEX entity_owner_idx IF NOT EXISTS FOR (e:Entity) ON (e.ownerId);
CREATE INDEX entity_case_idx IF NOT EXISTS FOR (e:Entity) ON (e.caseId);
CREATE INDEX relationship_owner_idx IF NOT EXISTS FOR ()-[r]->() ON (r.ownerId);
```

### Swarm Worker Tuning

Adjust worker count based on CPU cores:

```bash
# In .env
SWARM_WORKER_COUNT=4  # Default: 3
CHUNK_SIZE=50000      # Characters per chunk
```

### Memory Management

For large documents, increase Node.js memory:

```bash
NODE_OPTIONS="--max-old-space-size=4096" npm run serve
```

---

## Backup and Recovery

### SQLite Backup

```bash
# Backup database
cp data/legal-discovery.db data/legal-discovery.db.backup.$(date +%Y%m%d)

# Restore
cp data/legal-discovery.db.backup.20260317 data/legal-discovery.db
```

### Neo4j Backup

```bash
# Neo4j Aura: Automatic backups via console
# Self-hosted: Use neo4j-admin dump
neo4j-admin database dump neo4j --to-path=/backups
```

---

## Support

For deployment issues, consult:
- GitHub Issues
- PHASE4_COMPLETION_REPORT.md for testing details
- Architecture documentation in code comments
