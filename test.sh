#!/bin/bash
# =============================================================================
# Comprehensive Test Suite Runner
# Runs all tests and generates report
# =============================================================================

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo "=================================================="
echo "  LEGAL DISCOVERY AI - TEST SUITE"
echo "  Running at: $(date)"
echo "=================================================="
echo ""

# Check if server is running
echo -n "Checking server status... "
if curl -s http://localhost:3000/api/health > /dev/null 2>&1; then
    echo -e "${GREEN}✓ Server is running${NC}"
else
    echo -e "${RED}✗ Server not responding on port 3000${NC}"
    echo "Please start the server: npm run dev"
    exit 1
fi

# Initialize counters
TOTAL=0
PASSED=0
FAILED=0

run_test() {
    local test_name=$1
    local endpoint=$2
    local expected_status=$3
    local check_json=$4
    
    TOTAL=$((TOTAL + 1))
    echo -n "Testing $test_name... "
    
    response=$(curl -s -w "\n%{http_code}" "$endpoint")
    body=$(echo "$response" | head -n -1)
    status=$(echo "$response" | tail -n 1)
    
    if [ "$status" == "$expected_status" ]; then
        if [ -n "$check_json" ]; then
            # Check if response is valid JSON
            if echo "$body" | jq . > /dev/null 2>&1; then
                echo -e "${GREEN}✓ PASSED${NC} (HTTP $status)"
                PASSED=$((PASSED + 1))
            else
                echo -e "${RED}✗ FAILED${NC} (Invalid JSON response)"
                FAILED=$((FAILED + 1))
            fi
        else
            echo -e "${GREEN}✓ PASSED${NC} (HTTP $status)"
            PASSED=$((PASSED + 1))
        fi
    else
        echo -e "${RED}✗ FAILED${NC} (Expected HTTP $expected_status, got HTTP $status)"
        FAILED=$((FAILED + 1))
    fi
}

echo ""
echo "--- Health Endpoints ---"
run_test "GET /api/health" "http://localhost:3000/api/health" "200" "json"
run_test "GET /api/health/simple" "http://localhost:3000/api/health/simple" "200" "json"
run_test "GET /api/health/ready" "http://localhost:3000/api/health/ready" "200" "json"
run_test "GET /api/health/live" "http://localhost:3000/api/health/live" "200" "json"

echo ""
echo "--- Agents API ---"
run_test "GET /api/agents" "http://localhost:3000/api/agents" "200" "json"
run_test "POST /api/agents/chat (no message)" "http://localhost:3000/api/agents/chat" "400" ""

echo ""
echo "--- Core APIs ---"
run_test "GET /api/cases" "http://localhost:3000/api/cases" "200" "json"
run_test "GET /api/files" "http://localhost:3000/api/files" "200" "json"
run_test "GET /api/stats" "http://localhost:3000/api/stats" "200" "json"
run_test "GET /api/settings/config" "http://localhost:3000/api/settings/config" "200" "json"
run_test "GET /api/events" "http://localhost:3000/api/events" "200" "json"
run_test "GET /api/entities" "http://localhost:3000/api/entities" "200" "json"
run_test "GET /api/relationships" "http://localhost:3000/api/relationships" "200" "json"

echo ""
echo "--- System Status ---"
run_test "GET /api/system/status" "http://localhost:3000/api/system/status" "200" "json"
run_test "GET /api/swarm/status" "http://localhost:3000/api/swarm/status" "200" "json"

echo ""
echo "--- Error Handling ---"
run_test "GET /api/nonexistent" "http://localhost:3000/api/nonexistent" "404" "json"

echo ""
echo "=================================================="
echo "  TEST SUMMARY"
echo "=================================================="
echo -e "Total Tests:  $TOTAL"
echo -e "Passed:       ${GREEN}$PASSED${NC}"
echo -e "Failed:       ${RED}$FAILED${NC}"
echo -e "Success Rate: $(( (PASSED * 100) / TOTAL ))%"
echo ""

if [ $FAILED -gt 0 ]; then
    echo -e "${RED}⚠️  Some tests failed. Review output above.${NC}"
    exit 1
else
    echo -e "${GREEN}✓ All tests passed!${NC}"
    echo ""
    echo "System is fully operational."
    exit 0
fi
