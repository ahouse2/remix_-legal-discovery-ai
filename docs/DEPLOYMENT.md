# Deployment Guide

This guide covers deploying Legal Discovery AI to various environments using Docker and traditional deployment methods.

---

## 📋 Table of Contents

- [Prerequisites](#prerequisites)
- [Docker Deployment (Recommended)](#docker-deployment-recommended)
- [Production Deployment](#production-deployment)
- [Cloud Deployment](#cloud-deployment)
- [Environment Configuration](#environment-configuration)
- [Database Setup](#database-setup)
- [Monitoring & Logging](#monitoring--logging)
- [Backup & Recovery](#backup--recovery)
- [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Required Software

- **Docker**: Version 20.10 or higher
- **Docker Compose**: Version 2.0 or higher
- **Node.js**: Version 18 or higher (for non-Docker deployment)
- **Neo4j**: Version 5.x (included in Docker Compose)
- **Redis**: Version 7.x (optional but recommended)

### Hardware Requirements

| Environment | CPU | RAM | Storage |
|-------------|-----|-----|---------|
| Development | 2 cores | 4 GB | 10 GB |
| Staging | 4 cores | 8 GB | 50 GB |
| Production | 8+ cores | 16+ GB | 200+ GB SSD |

---

## Docker Deployment (Recommended)

### Quick Start with Docker Compose

1. **Clone the repository**

```bash
git clone https://github.com/your-org/legal-discovery-ai.git
cd legal-discovery-ai
```

2. **Create environment file**

```bash
cp .env.example .env
# Edit .env with your production values
nano .env
```

3. **Start all services**

```bash
docker-compose up -d
```

This starts:
- Legal Discovery AI application
- Neo4j graph database
- Redis cache
- PostgreSQL (optional, for future use)

4. **Verify services are running**

```bash
docker-compose ps
```

Expected output:
```
NAME                          STATUS    PORTS
legal-discovery-app           Up        0.0.0.0:3001->3001/tcp
legal-discovery-neo4j         Up        0.0.0.0:7687->7687/tcp
legal-discovery-redis         Up        0.0.0.0:6379->6379/tcp
```

5. **Access the application**

Open http://localhost:3001 in your browser.

### Docker Compose File

Create `docker-compose.yml`:

```yaml
version: '3.8'

services:
  app:
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - "3001:3001"
    environment:
      - NODE_ENV=production
      - DATABASE_PATH=/app/data/legal-discovery.db
      - NEO4J_URI=bolt://neo4j:7687
      - NEO4J_USER=neo4j
      - NEO4J_PASSWORD=${NEO4J_PASSWORD}
      - REDIS_HOST=redis
      - REDIS_PORT=6379
      - OPENROUTER_API_KEY=${OPENROUTER_API_KEY}
    volumes:
      - app-data:/app/data
      - app-uploads:/app/uploads
    depends_on:
      neo4j:
        condition: service_healthy
      redis:
        condition: service_started
    restart: unless-stopped
    networks:
      - legal-discovery-network

  neo4j:
    image: neo4j:5.15-enterprise
    ports:
      - "7687:7687"
      - "7474:7474"
    environment:
      - NEO4J_AUTH=neo4j/${NEO4J_PASSWORD}
      - NEO4J_ACCEPT_LICENSE_AGREEMENT=yes
      - NEO4J_PLUGINS=["apoc"]
      - NEO4J_dbms_memory_heap_initial__size=512M
      - NEO4J_dbms_memory_heap_max__size=1G
    volumes:
      - neo4j-data:/data
      - neo4j-import:/import
    healthcheck:
      test: ["CMD", "neo4j-admin", "dbms", "report"]
      interval: 30s
      timeout: 10s
      retries: 3
    restart: unless-stopped
    networks:
      - legal-discovery-network

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    command: redis-server --appendonly yes
    volumes:
      - redis-data:/data
    restart: unless-stopped
    networks:
      - legal-discovery-network

volumes:
  app-data:
  app-uploads:
  neo4j-data:
  redis-data:

networks:
  legal-discovery-network:
    driver: bridge
```

---

## Production Deployment

### Dockerfile

Create `Dockerfile` in the root directory:

```dockerfile
# Build stage
FROM node:18-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY tsconfig*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy source code
COPY . .

# Build application
RUN npm run build

# Production stage
FROM node:18-alpine

WORKDIR /app

# Install production dependencies only
COPY package*.json ./
RUN npm ci --only=production && npm cache clean --force

# Copy built application from builder
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/start.sh ./

# Create data directories
RUN mkdir -p /app/data /app/uploads /app/logs && \
    chown -R node:node /app

# Switch to non-root user
USER node

# Expose port
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3001/api/health || exit 1

# Start application
CMD ["./start.sh", "--prod"]
```

### Production Environment Variables

Create `.env.production`:

```bash
# Application
NODE_ENV=production
PORT=3001
LOG_LEVEL=info

# Database
DATABASE_PATH=/app/data/legal-discovery.db

# Neo4j
NEO4J_URI=bolt://neo4j:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=strong-password-here

# Redis
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=redis-password-here
REDIS_DB=0
REDIS_KEY_PREFIX=ldai:prod:
REDIS_DEFAULT_TTL=600

# AI Providers
OPENROUTER_API_KEY=sk-or-prod-key
GOOGLE_API_KEY=google-prod-key

# Authentication
GOOGLE_CLIENT_ID=prod-client-id
GOOGLE_CLIENT_SECRET=prod-client-secret
JWT_SECRET=very-long-random-string-min-64-chars

# Performance
BATCH_SIZE=20
MAX_CONCURRENT_BATCHES=5
LAZY_DEFAULT_PAGE_SIZE=100
MAX_CONCURRENT_WORKERS=16

# Monitoring
SENTRY_DSN=https://your-sentry-dsn
ENABLE_METRICS=true
```

### Starting Production

```bash
# Build Docker image
docker build -t legal-discovery-ai:latest .

# Run with production environment
docker run -d \
  --name legal-discovery-prod \
  --env-file .env.production \
  -p 3001:3001 \
  -v legal-discovery-data:/app/data \
  -v legal-discovery-uploads:/app/uploads \
  legal-discovery-ai:latest

# View logs
docker logs -f legal-discovery-prod

# Check health
curl http://localhost:3001/api/health
```

---

## Cloud Deployment

### AWS Deployment

#### Using ECS (Elastic Container Service)

1. **Create ECR repository**

```bash
aws ecr create-repository --repository-name legal-discovery-ai
```

2. **Push image to ECR**

```bash
aws ecr get-login-password --region us-east-1 | \
  docker login --username AWS --password-stdin <account-id>.dkr.ecr.us-east-1.amazonaws.com

docker tag legal-discovery-ai:latest \
  <account-id>.dkr.ecr.us-east-1.amazonaws.com/legal-discovery-ai:latest

docker push <account-id>.dkr.ecr.us-east-1.amazonaws.com/legal-discovery-ai:latest
```

3. **Deploy to ECS**

Use the provided `ecs-task-definition.json`:

```json
{
  "family": "legal-discovery-ai",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "2048",
  "memory": "4096",
  "containerDefinitions": [
    {
      "name": "legal-discovery-ai",
      "image": "<account-id>.dkr.ecr.us-east-1.amazonaws.com/legal-discovery-ai:latest",
      "portMappings": [
        {
          "containerPort": 3001,
          "protocol": "tcp"
        }
      ],
      "environment": [
        {
          "name": "NODE_ENV",
          "value": "production"
        }
      ],
      "secrets": [
        {
          "name": "NEO4J_PASSWORD",
          "valueFrom": "arn:aws:secretsmanager:us-east-1:<account-id>:secret:legal-discovery/neo4j-password"
        }
      ],
      "logConfiguration": {
        "logDriver": "awslogs",
        "options": {
          "awslogs-group": "/ecs/legal-discovery-ai",
          "awslogs-region": "us-east-1",
          "awslogs-stream-prefix": "ecs"
        }
      },
      "healthCheck": {
        "command": ["CMD-SHELL", "curl -f http://localhost:3001/api/health || exit 1"],
        "interval": 30,
        "timeout": 5,
        "retries": 3,
        "startPeriod": 60
      }
    }
  ]
}
```

### Google Cloud Platform

#### Using Cloud Run

```bash
# Build and push to GCR
gcloud builds submit --tag gcr.io/<project-id>/legal-discovery-ai

# Deploy to Cloud Run
gcloud run deploy legal-discovery-ai \
  --image gcr.io/<project-id>/legal-discovery-ai \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production \
  --set-secrets NEO4J_PASSWORD=neo4j-password:latest
```

### Azure

#### Using Azure Container Instances

```bash
# Create resource group
az group create --name legal-discovery-rg --location eastus

# Deploy container
az container create \
  --resource-group legal-discovery-rg \
  --name legal-discovery-ai \
  --image legal-discovery-ai:latest \
  --dns-name-label legal-discovery-ai \
  --ports 3001 \
  --environment-variables NODE_ENV=production \
  --secure-environment-variables NEO4J_PASSWORD=<password>
```

---

## Environment Configuration

### Development vs Production

| Setting | Development | Production |
|---------|-------------|------------|
| NODE_ENV | development | production |
| LOG_LEVEL | debug | info |
| BATCH_SIZE | 10 | 20 |
| MAX_CONCURRENT_WORKERS | 4 | 16 |
| REDIS_DEFAULT_TTL | 300 | 600 |
| DEBUG | * | (empty) |

### Environment Variable Priority

1. Environment variables (highest priority)
2. `.env.production` (production only)
3. `.env.local` (local overrides)
4. `.env` (base configuration)

---

## Database Setup

### Neo4j Initialization

```bash
# Connect to Neo4j
docker exec -it legal-discovery-neo4j cypher-shell -u neo4j -p <password>

# Create constraints
CREATE CONSTRAINT entity_id IF NOT EXISTS FOR (e:Entity) REQUIRE e.id IS UNIQUE;
CREATE CONSTRAINT relationship_id IF NOT EXISTS FOR (r:Relationship) REQUIRE r.id IS UNIQUE;
CREATE INDEX entity_caseId IF NOT EXISTS FOR (e:Entity) ON (e.caseId);
CREATE INDEX entity_type IF NOT EXISTS FOR (e:Entity) ON (e.type);

# Verify indexes
SHOW INDEXES;
```

### SQLite Backup

```bash
# Backup SQLite database
docker cp legal-discovery-app:/app/data/legal-discovery.db ./backup-$(date +%Y%m%d).db

# Restore from backup
docker cp backup-20240319.db legal-discovery-app:/app/data/legal-discovery.db
```

---

## Monitoring & Logging

### Health Checks

```bash
# Application health
curl http://localhost:3001/api/health

# Neo4j health
docker exec legal-discovery-neo4j neo4j-admin dbms report

# Redis health
docker exec legal-discovery-redis redis-cli ping
```

### Log Aggregation

Configure logging drivers in `docker-compose.yml`:

```yaml
services:
  app:
    logging:
      driver: "json-file"
      options:
        max-size: "10m"
        max-file: "3"
```

### Metrics Collection

Enable Prometheus metrics:

```bash
# Add to .env
ENABLE_METRICS=true
METRICS_PORT=9090
```

---

## Backup & Recovery

### Automated Backups

Create `backup.sh`:

```bash
#!/bin/bash

BACKUP_DIR="/backups/legal-discovery"
DATE=$(date +%Y%m%d_%H%M%S)

# Create backup directory
mkdir -p $BACKUP_DIR

# Backup SQLite database
docker cp legal-discovery-app:/app/data/legal-discovery.db \
  $BACKUP_DIR/database-$DATE.db

# Backup Neo4j
docker exec legal-discovery-neo4j neo4j-admin dump \
  --to-path=/backups \
  --database=neo4j
docker cp legal-discovery-neo4j:/backups/neo4j.dump \
  $BACKUP_DIR/neo4j-$DATE.dump

# Backup uploads
tar -czf $BACKUP_DIR/uploads-$DATE.tar.gz \
  -C /var/lib/docker/volumes/app-uploads/_data .

# Delete old backups (keep 30 days)
find $BACKUP_DIR -type f -mtime +30 -delete

echo "Backup completed: $DATE"
```

### Disaster Recovery

```bash
# Restore Neo4j from backup
docker cp neo4j.dump legal-discovery-neo4j:/backups/
docker exec legal-discovery-neo4j neo4j-admin load \
  --from-path=/backups \
  --database=neo4j \
  --force

# Restart Neo4j
docker-compose restart neo4j
```

---

## Troubleshooting

### Common Issues

**Container won't start:**

```bash
# Check logs
docker-compose logs app

# Verify environment variables
docker-compose config
```

**Database connection failed:**

```bash
# Test Neo4j connectivity
docker exec legal-discovery-neo4j neo4j status

# Check network
docker network inspect legal-discovery-network
```

**High memory usage:**

```bash
# Check container stats
docker stats legal-discovery-app

# Adjust worker count
export MAX_CONCURRENT_WORKERS=8
docker-compose restart app
```

### Getting Help

- Check application logs: `docker-compose logs -f app`
- Review Neo4j logs: `docker-compose logs -f neo4j`
- Inspect container: `docker exec -it legal-discovery-app sh`

---

*Last updated: 2026-03-19*
