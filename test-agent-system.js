#!/usr/bin/env node
/**
 * Test script for Legal Discovery AI Agent System
 * Run with: node test-agent-system.js
 */

import { CourtListenerScraper, LegInfoScraper } from './server/services/agents/index.js';

console.log('🧪 Testing Legal Discovery AI Agent System\n');

// Test 1: CourtListener Scraper
async function testCourtListener() {
  console.log('1️⃣ Testing CourtListener Scraper...');
  
  const scraper = new CourtListenerScraper();
  
  if (!process.env.COURT_LISTENER_API_KEY) {
    console.log('   ⚠️ COURT_LISTENER_API_KEY not configured, skipping live test\n');
    return;
  }
  
  try {
    const cases = await scraper.searchCases('child custody', {
      limit: 3
    });
    
    console.log(`   ✅ Found ${cases.length} cases`);
    if (cases.length > 0) {
      console.log(`   Sample: ${cases[0].caseName}`);
      console.log(`   Court: ${cases[0].court}`);
    }
  } catch (error) {
    console.log(`   ❌ Error: ${error.message}`);
  }
  
  console.log('');
}

// Test 2: LegInfo Scraper
async function testLegInfo() {
  console.log('2️⃣ Testing LegInfo Scraper...');
  
  const scraper = new LegInfoScraper();
  
  try {
    // Test getting a specific section
    const section = await scraper.getSection('FAM', '3020');
    
    if (section) {
      console.log(`   ✅ Retrieved ${section.fullSectionNumber}`);
      console.log(`   Topics: ${section.topics?.join(', ') || 'none'}`);
    } else {
      console.log('   ⚠️ Could not retrieve section');
    }
  } catch (error) {
    console.log(`   ❌ Error: ${error.message}`);
  }
  
  console.log('');
}

// Test 3: Citation Extraction
async function testCitationExtraction() {
  console.log('3️⃣ Testing Citation Extraction...');
  
  const { LegalResearchAgent } = await import('./server/services/agents/legal-research-agent.js');
  const agent = new LegalResearchAgent();
  
  const text = `
    As established in Smith v. Jones, 123 F.3d 456 (9th Cir. 2020), 
    and under Cal. Fam. Code § 3020, the court must consider the best interest of the child.
    See also Marriage of Brown (2019) 45 Cal.App.5th 123.
  `;
  
  try {
    const citations = await agent.extractCitations(text);
    console.log(`   ✅ Extracted ${citations.length} citations`);
    citations.forEach((cit, i) => {
      console.log(`      ${i + 1}. ${cit.citation} (${cit.type})`);
    });
  } catch (error) {
    console.log(`   ❌ Error: ${error.message}`);
  }
  
  console.log('');
}

// Test 4: Memory System
async function testMemorySystem() {
  console.log('4️⃣ Testing Memory System...');
  
  try {
    const { getDb } = await import('./server/database/sqlite.js');
    const { VectorStore } = await import('./server/services/memory/vector-store.js');
    const { AgentMemorySystem } = await import('./server/services/memory/agent-memory-system.js');
    
    const db = getDb();
    const vectorStore = new VectorStore(db);
    const memory = new AgentMemorySystem(db, vectorStore);
    
    // Form a test memory
    const memoryId = await memory.formMemory({
      type: 'semantic',
      content: 'California Family Code section 3020 establishes that the health, safety, and welfare of the child is the paramount concern in custody determinations.',
      metadata: {
        source: 'test',
        timestamp: new Date().toISOString(),
        tags: ['family-law', 'child-custody']
      }
    });
    
    console.log(`   ✅ Created memory: ${memoryId}`);
    
    // Retrieve memories
    const memories = await memory.retrieveMemories({
      text: 'child custody welfare standard',
      limit: 5
    });
    
    console.log(`   ✅ Retrieved ${memories.length} memories`);
    
    // Get stats
    const stats = memory.getStats();
    console.log(`   📊 Total memories: ${stats.total}`);
    
  } catch (error) {
    console.log(`   ❌ Error: ${error.message}`);
  }
  
  console.log('');
}

// Run all tests
async function runTests() {
  console.log('Starting agent system tests...\n');
  
  await testCourtListener();
  await testLegInfo();
  await testCitationExtraction();
  await testMemorySystem();
  
  console.log('✅ All tests completed!\n');
}

// Handle errors
runTests().catch(error => {
  console.error('💥 Test suite failed:', error);
  process.exit(1);
});
