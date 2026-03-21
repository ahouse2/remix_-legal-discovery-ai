# One-Click App Launcher

## Quick Start

The easiest way to start the Legal Discovery AI application is with the one-click launcher:

```bash
# Development mode (default) - includes Hot Module Replacement
./start.sh

# Production mode - optimized build
./start.sh --prod

# Or using npm:
npm start           # Development mode
npm run serve       # Production mode
```

## Development vs Production Mode

### 🛠️ Development Mode (Default)

**Best for:** Daily development, testing new features, debugging

**Features:**
- ✅ **Hot Module Replacement (HMR)** - Browser auto-refreshes on file changes
- ✅ **Source maps** - Full debugging with original source code
- ✅ **Fast iteration** - No build step needed
- ✅ **Detailed errors** - Clear error messages with line numbers

**Trade-offs:**
- ❌ Slower page loads (compiles on-the-fly)
- ❌ Larger bundle size (not minified)
- ❌ No code splitting

**Start with:**
```bash
./start.sh              # or
npm start               # or
npm run dev
```

### 🚀 Production Mode

**Best for:** Performance testing, end-user deployment

**Features:**
- ✅ **Pre-built bundles** - Fast page loads
- ✅ **Minification** - 30-50% smaller files
- ✅ **Tree-shaking** - Removes unused code
- ✅ **Code splitting** - Loads only what's needed
- ✅ **Aggressive caching** - Better subsequent loads

**Trade-offs:**
- ❌ No HMR (manual refresh needed)
- ❌ Build step required before starting
- ❌ Minified error messages

**Start with:**
```bash
./start.sh --prod       # or
npm run serve
```

## Comparison Table

| Feature | Development | Production |
|---------|-------------|------------|
| **Page Load** | ~2-3 seconds | ~0.5-1 second |
| **Bundle Size** | ~5 MB | ~1.5 MB |
| **HMR** | ✅ Yes | ❌ No |
| **Source Maps** | ✅ Full | ❌ Removed |
| **Build Time** | None | ~30-60 seconds |
| **Use Case** | Coding | Testing/Deployment |

## What the Launcher Does

The `start.sh` script performs 6 automated steps:

### 1. ✅ Node.js Verification
- Checks if Node.js 18+ is installed
- Verifies npm is available
- Shows version information

### 2. 📦 Dependency Installation
- Automatically installs dependencies if `node_modules` is missing
- Skips installation if already present
- Shows progress spinner during installation

### 3. 💾 Data Directory Setup
- Creates `data/` directory if it doesn't exist
- Shows database file size if it exists
- Ensures proper permissions

### 4. 🔐 Environment Configuration
- Creates `.env` template if missing
- Pre-configures with all required environment variables
- Detects which providers are already configured
- Shows helpful setup tips

### 5. 🔨 Application Build
- Compiles TypeScript to JavaScript
- Bundles frontend assets
- Optimizes for production

### 6. 🚀 Server Launch
- Starts the development server
- Runs bootstrap health checks
- Initializes SQLite database
- Tests Neo4j connection (if configured)
- Starts background services (swarm coordinator, convergence engine)

## First-Time Setup

On first run, the launcher will create a `.env` file with this template:

```bash
# Google OAuth (REQUIRED for authentication)
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret

# LLM Providers (configure at least ONE)
GEMINI_API_KEY=your-gemini-api-key          # Recommended for accuracy
OPENROUTER_API_KEY=your-openrouter-api-key  # Multiple models
OLLAMA_BASE_URL=http://localhost:11434      # Local, free

# Neo4j (OPTIONAL - works without it)
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=your-neo4j-password

# Application Settings
PORT=3000
NODE_ENV=development
```

### Getting Your Credentials

**Google OAuth:**
1. Go to [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
2. Create OAuth 2.0 credentials
3. Copy Client ID and Client Secret to `.env`

**Gemini API Key:**
1. Go to [Google AI Studio](https://makersuite.google.com/app/apikey)
2. Create API key
3. Copy to `.env`

**OpenRouter API Key:**
1. Go to [OpenRouter](https://openrouter.ai/keys)
2. Create API key
3. Copy to `.env`

**Ollama (No key needed):**
1. Install from [ollama.ai](https://ollama.ai)
2. Run `ollama pull llama3`
3. Default URL already configured

## System Requirements

- **Node.js**: 18.0 or higher
- **npm**: 9.0 or higher
- **Disk Space**: ~500MB for dependencies + database
- **Memory**: 2GB RAM minimum, 4GB recommended

## Bootstrap Health Checks

When the app starts, it automatically verifies:

✅ **SQLite Database** - Connection test, table verification  
✅ **Data Directory** - Exists and is writable  
✅ **Environment Variables** - Required values present  
⚠️ **Neo4j** - Optional, shows warning if not configured  

If any critical check fails, the app will exit with an error message.

## Background Services

After successful startup, these services start automatically:

- **Swarm Coordinator** - Manages parallel document processing workers (classifier, extractor, vision, embedding, synthesizer)
- **Convergence Engine** - Runs entity resolution and relationship inference every 5 minutes
- **Autonomy Engine** - Continuous autonomous case building, auto-scraping, timeline generation, and event processing
- **Auto-Refresh System** - Broadcasts updates to connected clients every 30 seconds
- **Health Monitor** - Available at `/api/health` endpoint

### Autonomy Engine Features

The autonomy engine enables fully autonomous operation:

✅ **Automatic Timeline Generation** - Creates intelligent timelines when documents are uploaded
✅ **Citation Auto-Scraping** - Detects missing citations and searches CourtListener, PACER, Judy Records
✅ **Legal Theory Research** - Automatically finds relevant case law and statutes
✅ **Entity Resolution** - Continuously refines knowledge graph, merges duplicates
✅ **Event-Driven Processing** - Responds to document uploads, event extraction, citation detection
✅ **Auto-Refresh UI** - Real-time updates without manual refresh

Configure autonomy settings via `/api/autonomy/config` or check status at `/api/autonomy/status`.

## Stopping the Server

Press `Ctrl+C` to gracefully shut down the server. The app will:
- Save current state
- Complete any in-progress tasks
- Close database connections
- Show goodbye message

## Troubleshooting

### "Node.js is not installed"
Install Node.js from [nodejs.org](https://nodejs.org/)

### "Dependencies incomplete"
Run `npm install` manually, then try `./start.sh` again

### "Bootstrap failed"
Check the error messages above. Common causes:
- Missing `.env` file
- Invalid database file
- Port 3000 already in use

### "Port already in use"
Either:
1. Stop the other process using port 3000
2. Change `PORT=3001` in your `.env` file

## Manual Start (Alternative)

If you prefer not to use the launcher:

```bash
# Install dependencies
npm install

# Set up environment
cp .env.example .env
# Edit .env with your credentials

# Build application
npm run build

# Start server
npm run dev
```

## Access the Application

Once started, open your browser to:

```
http://localhost:3000
```

You'll see the login page. Use your Google account to authenticate.

---

**Need Help?** Check the main README.md for more documentation.
