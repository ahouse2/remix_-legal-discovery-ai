# Design: Orchestrated Swarm for Resilient Legal Discovery

## Overview
This design replaces the legacy Firebase backend with a **local-first SQLite** architecture and implements a multi-agent **Gemini Swarm** for high-fidelity document processing and a self-learning knowledge graph. The goal is to eliminate "painfully slow" processing, prevent progress loss during interruptions, and provide a true one-click launch experience.

## Chosen Approach: Orchestrated Intelligence
We will use a **Dynamic Orchestration** pattern where a central Coordinator agent manages a specialized workforce. This approach prioritizes the quality of "actionable intelligence" extracted from raw legal evidence.

### Trade-offs Considered
- **Quality vs. Speed:** Chosen "Specialized Workers" (Vision, OCR, Legal) provide higher accuracy than "All-in-One" workers at the cost of multiple API calls.
- **Complexity vs. Resilience:** The "Chunk-Level Resumption" in SQLite adds database overhead but guarantees that no work is ever repeated after a crash.
- **Local vs. Cloud:** Migrating from Firebase to SQLite simplifies the "one-click" goal and removes cloud latency for state management.

## High-Level Architecture
1.  **Backend Substrate:** Node.js Express + SQLite (replacing Firebase).
2.  **Swarm Coordinator:** A long-running process that monitors the SQLite `TaskBoard` table.
3.  **Specialized Workers:**
    -   **Classifier:** Identifies file type and selects the appropriate pipeline.
    -   **Vision Agent:** Processes images and scanned PDFs.
    -   **Extraction Agent:** Extracts entities, properties, and relationships from text.
    -   **Synthesizer:** Merges chunks from large files into a coherent document summary.
    -   **Embedding Agent:** Generates vector embeddings for all extracted data.
4.  **Convergence Engine:** Background agents that iteratively refine the Neo4j graph using "Schema Stability" metrics.

## Functional Requirements

### FR1: Local-First Persistence (SQLite Migration)
- The system must use SQLite for all application state, case metadata, and processing queues.
- **Exception:** If SQLite database becomes corrupted, system will attempt recovery from the last `WAL` checkpoint or initialize a fresh DB from Drive metadata.
- **Edge Case:** When running multiple instances, the system must use SQLite `IMMEDIATE` transactions to prevent database locks.

### FR2: Dynamic Parallel Processing (Swarm)
- The system must spawn a swarm of agents to process files in parallel based on a configurable concurrency limit.
- **Exception:** If an LLM provider returns a 429 (Rate Limit), the affected agent will implement an exponential backoff strategy without stalling the entire swarm.
- **Edge Case:** If a file is extremely large, the system must trigger "Chunk-Level" processing, splitting the file into page ranges for multiple agents.

### FR3: Chunk-Level Resumption
- Every individual processing task (e.g., page 10-20 extraction) must be tracked in the `TaskBoard` table with states: `PENDING`, `CLAIMED`, `COMPLETED`, `FAILED`.
- **Exception:** If an agent process dies silently, the Coordinator will "re-queue" any tasks that have been in `CLAIMED` status for over 10 minutes.
- **Edge Case:** If a session is interrupted, the system will resume the `CLAIMED` tasks immediately upon the next launch.

### FR4: Self-Learning Graph Refinement
- Agents must continuously scan the Neo4j graph to resolve duplicate entities and infer missing relationships.
- **Exception:** If a "Refinement Loop" finds no changes for 2 consecutive cycles, the system enters "Hibernation" until new data is ingested.
- **Edge Case:** When resolving conflicting entity names (e.g., "IBM" vs "Intl Business Machines"), the system must preserve all underlying evidence links.

### FR5: One-Click Launch
- The system must automatically initialize the SQLite DB and verify Neo4j connectivity on startup.
- **Exception:** If Neo4j is unreachable, the UI will degrade gracefully to "Document Only" mode with a warning.
- **Edge Case:** If environment variables are missing, the system will launch a "Setup Wizard" page instead of crashing.
