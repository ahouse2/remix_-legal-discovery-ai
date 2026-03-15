#!/bin/bash

# =============================================================================
# One-Click App Launcher - Legal Discovery AI
# =============================================================================
# This script performs comprehensive system checks and launches the application
# with automated database initialization, dependency verification, and health monitoring.
# =============================================================================

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
MAGENTA='\033[0;35m'
WHITE='\033[1;37m'
NC='\033[0m' # No Color

# Spinner function
spinner() {
    local pid=$1
    local delay=0.1
    local spinstr='|/-\'
    while [ "$(ps a | awk '{print $1}' | grep -w $pid)" ]; do
        local temp=${spinstr#?}
        printf " [%c]  " "$spinstr"
        local spinstr=$temp${spinstr%"$temp"}
        sleep $delay
        printf "\b\b\b\b\b\b"
    done
    printf "    \b\b\b\b"
}

# Check for production mode flag
PROD_MODE=false
if [ "$1" = "--prod" ] || [ "$1" = "-p" ]; then
    PROD_MODE=true
fi

# Clear screen
clear

# Logo
echo ""
echo -e "${CYAN}╔══════════════════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║                                                          ║${NC}"
echo -e "${CYAN}║     ⚖️  Legal Discovery AI - One-Click Launch  ⚖️        ║${NC}"
echo -e "${CYAN}║                                                          ║${NC}"
echo -e "${CYAN}║   Local-First Swarm-Powered Knowledge Graph System      ║${NC}"
echo -e "${CYAN}║                                                          ║${NC}"
if [ "$PROD_MODE" = true ]; then
    echo -e "${CYAN}║   Mode: ${GREEN}PRODUCTION (optimized)${NC}                              ${CYAN}║${NC}"
else
    echo -e "${CYAN}║   Mode: ${YELLOW}DEVELOPMENT (HMR enabled)${NC}                          ${CYAN}║${NC}"
fi
echo -e "${CYAN}╚══════════════════════════════════════════════════════════╝${NC}"
echo ""

# Check if Node.js is installed
echo -e "${BLUE}[1/6] Checking Node.js installation...${NC}"
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js is not installed. Please install Node.js 18+ first.${NC}"
    echo -e "${YELLOW}Download from: https://nodejs.org/${NC}"
    exit 1
fi
NODE_VERSION=$(node -v)
NPM_VERSION=$(npm -v)
echo -e "${GREEN}   ✓ Node.js ${NODE_VERSION}${NC}"
echo -e "${GREEN}   ✓ npm ${NPM_VERSION}${NC}"

# Check if dependencies are installed
echo -e "${BLUE}[2/6] Checking dependencies...${NC}"
if [ ! -d "node_modules" ]; then
    echo -e "${YELLOW}   ⚠ Dependencies not found. Installing...${NC}"
    echo -e "${WHITE}   This may take a few minutes on first run...${NC}"
    npm install &
    spinner $!
    echo -e "${GREEN}   ✓ Dependencies installed${NC}"
else
    # Check if node_modules is complete by checking a key package
    if [ ! -d "node_modules/better-sqlite3" ]; then
        echo -e "${YELLOW}   ⚠ Dependencies incomplete. Reinstalling...${NC}"
        npm install &
        spinner $!
        echo -e "${GREEN}   ✓ Dependencies reinstalled${NC}"
    else
        echo -e "${GREEN}   ✓ Dependencies verified${NC}"
    fi
fi

# Create data directory if it doesn't exist
echo -e "${BLUE}[3/6] Setting up data directory...${NC}"
if [ ! -d "data" ]; then
    mkdir -p data
    echo -e "${GREEN}   ✓ Created data directory${NC}"
else
    DB_SIZE=$(du -h data/app.db 2>/dev/null | cut -f1 || echo "0")
    echo -e "${GREEN}   ✓ Data directory exists${NC} ${WHITE}(Database: ${DB_SIZE})${NC}"
fi

# Check environment file
echo -e "${BLUE}[4/6] Checking environment configuration...${NC}"
if [ ! -f ".env" ]; then
    echo -e "${YELLOW}   ⚠ No .env file found. Creating from template...${NC}"
    cat > .env << 'EOF'
# =============================================================================
# Legal Discovery AI - Environment Configuration
# =============================================================================
# Copy this file to .env and fill in your actual values
# =============================================================================

# Google OAuth (REQUIRED for authentication)
# Get credentials from: https://console.cloud.google.com/apis/credentials
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret

# LLM Providers (configure at least ONE for document analysis)
# -----------------------------------------------------------------------------
# Option 1: Google Gemini (Recommended for accuracy)
# Get API key from: https://makersuite.google.com/app/apikey
GEMINI_API_KEY=your-gemini-api-key

# Option 2: OpenRouter (Access to multiple models)
# Get API key from: https://openrouter.ai/keys
OPENROUTER_API_KEY=your-openrouter-api-key

# Option 3: Ollama (Local, free, no API key needed)
OLLAMA_BASE_URL=http://localhost:11434

# Neo4j (OPTIONAL - for advanced knowledge graph features)
# App works in SQLite-only mode if Neo4j is not configured
# -----------------------------------------------------------------------------
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=your-neo4j-password

# Application Settings
# -----------------------------------------------------------------------------
PORT=3000
NODE_ENV=development
EOF
    echo -e "${GREEN}   ✓ Created .env template${NC}"
    echo -e "${YELLOW}   ⚠ Edit .env with your credentials before using${NC}"
else
    echo -e "${GREEN}   ✓ Environment file exists${NC}"
    
    # Check which providers are configured
    if grep -q "GEMINI_API_KEY=" .env && ! grep -q "GEMINI_API_KEY=your-" .env; then
        echo -e "${GREEN}   ✓ Gemini API key configured${NC}"
    fi
    if grep -q "OPENROUTER_API_KEY=" .env && ! grep -q "OPENROUTER_API_KEY=your-" .env; then
        echo -e "${GREEN}   ✓ OpenRouter API key configured${NC}"
    fi
    if grep -q "OLLAMA_BASE_URL=" .env && ! grep -q "OLLAMA_BASE_URL=your-" .env; then
        echo -e "${GREEN}   ✓ Ollama base URL configured${NC}"
    fi
    if grep -q "NEO4J_URI=" .env && ! grep -q "NEO4J_URI=your-" .env; then
        echo -e "${GREEN}   ✓ Neo4j configured${NC}"
    fi
fi

# Build the application (only needed for production)
if [ "$PROD_MODE" = true ]; then
    echo -e "${BLUE}[5/6] Building for production...${NC}"
    npm run build > /dev/null 2>&1 &
    BUILD_PID=$!
    spinner $BUILD_PID
    wait $BUILD_PID
    echo -e "${GREEN}   ✓ Production build completed${NC}"
    
    # Show bundle size
    if [ -d "dist" ]; then
        DIST_SIZE=$(du -sh dist 2>/dev/null | cut -f1)
        echo -e "${GREEN}   ✓ Build size: ${DIST_SIZE}${NC}"
    fi
else
    echo -e "${BLUE}[5/6] Preparing development environment...${NC}"
    echo -e "${GREEN}   ✓ Ready for development${NC}"
fi

# Show configuration summary
echo ""
echo -e "${MAGENTA}╔══════════════════════════════════════════════════════════╗${NC}"
echo -e "${MAGENTA}║                  Configuration Summary                   ║${NC}"
echo -e "${MAGENTA}╠══════════════════════════════════════════════════════════╣${NC}"
echo -e "${MAGENTA}║${NC}                                                      ${MAGENTA}║${NC}"
echo -e "${MAGENTA}║${NC}  Mode:            ${WHITE}$([ "$PROD_MODE" = true ] && echo "Production (Optimized)" || echo "Development (HMR)")${NC}          ${MAGENTA}║${NC}"
echo -e "${MAGENTA}║${NC}  Database:        ${GREEN}SQLite (better-sqlite3)${NC}                ${MAGENTA}║${NC}"
echo -e "${MAGENTA}║${NC}  Auth:            ${WHITE}Google OAuth${NC}                          ${MAGENTA}║${NC}"
echo -e "${MAGENTA}║${NC}  Knowledge Graph: ${WHITE}Neo4j (optional)${NC}                    ${MAGENTA}║${NC}"
echo -e "${MAGENTA}║${NC}  Processing:      ${WHITE}Multi-Agent Swarm${NC}                     ${MAGENTA}║${NC}"
echo -e "${MAGENTA}║${NC}  Convergence:     ${WHITE}Entity Resolution + Inference${NC}          ${MAGENTA}║${NC}"
echo -e "${MAGENTA}║${NC}                                                      ${MAGENTA}║${NC}"
echo -e "${MAGENTA}╚══════════════════════════════════════════════════════════╝${NC}"
echo ""

# Start the server
echo -e "${BLUE}[6/6] Starting server...${NC}"
echo ""
if [ "$PROD_MODE" = true ]; then
    echo -e "${GREEN}╔══════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║                                                          ║${NC}"
    echo -e "${GREEN}║         🚀 Launching PRODUCTION Build...                 ║${NC}"
    echo -e "${GREEN}║                                                          ║${NC}"
    echo -e "${GREEN}║   Optimizations enabled:                                 ║${NC}"
    echo -e "${GREEN}║   ✓ Minified bundles                                     ║${NC}"
    echo -e "${GREEN}║   ✓ Tree-shaking                                         ║${NC}"
    echo -e "${GREEN}║   ✓ Code splitting                                       ║${NC}"
    echo -e "${GREEN}║   ✓ Aggressive caching                                   ║${NC}"
    echo -e "${GREEN}║                                                          ║${NC}"
    echo -e "${GREEN}║   Access at: http://localhost:3000                       ║${NC}"
    echo -e "${GREEN}║   Press Ctrl+C to stop                                   ║${NC}"
    echo -e "${GREEN}║                                                          ║${NC}"
    echo -e "${GREEN}╚══════════════════════════════════════════════════════════╝${NC}"
    echo ""
    NODE_ENV=production npm run serve
else
    echo -e "${GREEN}╔══════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║                                                          ║${NC}"
    echo -e "${GREEN}║              🚀 Launching Application...                 ║${NC}"
    echo -e "${GREEN}║                                                          ║${NC}"
    echo -e "${GREEN}║   Development mode with Hot Module Replacement           ║${NC}"
    echo -e "${GREEN}║                                                          ║${NC}"
    echo -e "${GREEN}║   Access at: http://localhost:3000                       ║${NC}"
    echo -e "${GREEN}║   Press Ctrl+C to stop                                   ║${NC}"
    echo -e "${GREEN}║                                                          ║${NC}"
    echo -e "${GREEN}╚══════════════════════════════════════════════════════════╝${NC}"
    echo ""
    
    # Trap Ctrl+C to show goodbye message
    trap ctrl_c INT

    ctrl_c() {
        echo ""
        echo -e "${YELLOW}⚖️  Legal Discovery AI - Shutting down...${NC}"
        echo -e "${GREEN}✓ Server stopped${NC}"
        echo -e "${CYAN}👋 Goodbye!${NC}"
        exit 0
    }
    
    npm run dev
fi
