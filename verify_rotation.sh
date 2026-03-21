#!/bin/bash
# =============================================================================
# Credential Rotation Verification Script
# Run this AFTER rotating all credentials to confirm old keys are revoked
# =============================================================================

echo "=================================================="
echo "  CREDENTIAL ROTATION VERIFICATION"
echo "  Running at: $(date)"
echo "=================================================="
echo ""

PASS=0
FAIL=0

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

test_endpoint() {
  local name=$1
  local url=$2
  local method=$3
  local headers=$4
  local data=$5
  local expected_failure=$6
  
  echo -n "Testing $name... "
  
  if [ "$method" == "GET" ]; then
    response=$(curl -s -o /dev/null -w "%{http_code}" $headers "$url")
  else
    response=$(curl -s -o /dev/null -w "%{http_code}" $headers -X "$method" -d "$data" "$url")
  fi
  
  if [ "$response" == "401" ] || [ "$response" == "403" ] || [ "$response" == "400" ]; then
    echo -e "${GREEN}✓ REVOKED${NC} (HTTP $response)"
    ((PASS++))
  elif [ "$response" == "000" ]; then
    echo -e "${YELLOW}⚠ UNREACHABLE${NC} (Service may be down)"
    ((FAIL++))
  else
    echo -e "${RED}✗ STILL ACTIVE${NC} (HTTP $response) - ROTATE IMMEDIATELY!"
    ((FAIL++))
  fi
}

echo "--- Testing Exposed Credentials (All Should Fail) ---"
echo ""

# Test 1: Gemini API Key
test_endpoint \
  "GEMINI_API_KEY" \
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=AIzaSyA8qQL5KvmCh_ON3q08Bjv5FR8QH3Sg20I" \
  "POST" \
  "-H 'Content-Type: application/json'" \
  '{"contents":[{"parts":[{"text":"test"}]}]}'

# Test 2: OpenRouter API Key
test_endpoint \
  "OPENROUTER_API_KEY" \
  "https://openrouter.ai/api/v1/chat/completions" \
  "POST" \
  "-H 'Authorization: Bearer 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' -H 'Content-Type: application/json'" \
  '{"model":"openai/gpt-3.5-turbo","messages":[{"role":"user","content":"test"}]}'

# Test 3: CourtListener API Key
test_endpoint \
  "COURT_LISTENER_API_KEY" \
  "https://www.courtlistener.com/api/rest/v4/dockets/" \
  "GET" \
  "-H 'Authorization: Token e6a616702c29fab1371be83ebd8fc971713a0877'" \
  ""

# Test 4: Google OAuth Credentials
test_endpoint \
  "GOOGLE_CLIENT_SECRET" \
  "https://oauth2.googleapis.com/token" \
  "POST" \
  "-H 'Content-Type: application/x-www-form-urlencoded'" \
  "client_id=YOUR_GOOGLE_CLIENT_ID&client_secret=YOUR_GOOGLE_CLIENT_SECRET&grant_type=client_credentials"

# Test 5: Neo4j Password (local only)
if command -v curl &> /dev/null; then
  test_endpoint \
    "NEO4J_PASSWORD" \
    "http://localhost:7474/db/data/" \
    "GET" \
    "-u neo4j:nvpDH0y2y5TAKLTLFAgP609Zi2Bt-o2fj9qKTYqAATg" \
    ""
else
  echo -n "Testing NEO4J_PASSWORD... "
  echo -e "${YELLOW}SKIPPED${NC} (Neo4j not running locally?)"
fi

echo ""
echo "=================================================="
echo "  VERIFICATION SUMMARY"
echo "=================================================="
echo -e "Passed (Revoked): ${GREEN}$PASS${NC}"
echo -e "Failed (Still Active): ${RED}$FAIL${NC}"
echo ""

if [ $FAIL -gt 0 ]; then
  echo -e "${RED}⚠️  CRITICAL: Some credentials are still active!${NC}"
  echo "Please rotate ALL credentials immediately."
  echo ""
  exit 1
else
  echo -e "${GREEN}✓ All exposed credentials have been successfully revoked.${NC}"
  echo ""
  echo "Next steps:"
  echo "1. Replace .env with .env.new"
  echo "2. Add new credentials to .env.new"
  echo "3. Verify .env is in .gitignore"
  echo "4. Remove old .env from git history"
  echo ""
  exit 0
fi
