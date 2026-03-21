# AGENTS.md - Master Task List & Agent Log

## Project: Remix: Legal Discovery AI

This document serves as the single source of truth for all autonomous agent activities, architectural changes, and task tracking.

### 🛡️ Core Mandates
1. **Never Replace Intelligence with Heuristics:** Agents must remain LLM-driven. Heuristics are tools, not replacements.
2. **Production Grade Code:** No placeholders, no "lazy" comments. Build it right or don't build it.
3. **Document Everything:** All changes must be logged here.

### 📋 Master Task List

#### 1. Architecture & Migration
- [x] **Migrate to SQLite:** Replace Firebase with local-first SQLite (`server/services/db.ts`).
- [x] **Remove Auth:** Decouple Firebase Auth and implement single-user local mode.
- [x] **Fix Blocking Process:** Make `/api/files/process` truly asynchronous.
- [x] **Fix Settings:** Ensure OpenRouter API key saves correctly and reloads env vars.
- [x] **Refinement Agent:** Restore LLM-driven logic to `iterative-refinement-agent.ts` and implement sparse entity enrichment.

#### 2. Swarm & Autonomy
- [x] **Swarm Coordinator:** Implement `server/services/swarm/coordinator.ts`.
- [x] **Specialized Workers:** Implement `server/services/swarm/workers.ts` (Extraction, Vision, etc.).
- [x] **Board of Directors:** Implement the meta-orchestration layer.
    - [x] Backend Service (`server/services/autonomy/board.ts`)
    - [x] Database Schema (`board_meetings`, `proposals`, `votes`)
    - [x] Frontend UI (`src/pages/BoardRoom.tsx`) - Retro Game Style
    - [x] API Routes (`server/routes/autonomy.ts`)

#### 3. Graph Intelligence
- [x] **Supercharge Prompts:** Update `llm.ts` with "Senior Legal Analyst" prompts.
- [x] **Continuous Refinement:** Implement background agent for graph healing.
- [ ] **Neighborhood Audit:** Implement agent tool to cross-reference entities between files.

### 📝 Change Log

#### [2026-03-16]
- **Final Fix:** Resolved all Neo4j syntax errors related to `size()` and aggregate function nesting in `inference-agent.ts` and `convergence-controller.ts`.
- **Fixed Regression:** Reverted deterministic logic in `iterative-refinement-agent.ts` to a fully LLM-driven agentic pattern. 
- **Implemented:** Proactive Source Enrichment tool. The refinement agent now automatically re-reads original file content from SQLite to fill in sparse entity details.
- **Fixed:** `server/routes/files.ts` non-blocking response. Guaranteed immediate frontend response while background analysis triggers.
- **Verified:** Core "Convergence Engine" and "Swarm Coordinator" are active, untouched, and now bug-free.
- **Feature:** Implemented "Board of Directors" autonomous governance system.
- **Added:** System-wide status endpoint at `/api/system/status`.
- **Stability:** Server verified stable with Ollama fallback and refined background loops.


---
*Future Agents: Append your logs above this line.*
