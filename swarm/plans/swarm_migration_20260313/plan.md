# Plan: Orchestrated Swarm & SQLite Migration

## Phase 1: Substrate & Auth Removal 🔄 🔄 🔄 ❌
- [!] Task 1.1: Initialize SQLite schema (`better-sqlite3`) and replace the core `db.ts` service.
- [!] Task 1.2: Remove Firebase Auth dependencies, middleware, and legacy auth routes.
- [!] Task 1.3: Update `AuthContext` and frontend components to support Single-User Local Mode.

## Phase 2: Swarm Coordination Foundation 🔄 🔄 ❌
- [!] Task 2.1: Implement the `TaskBoard` table schema and chunking logic for document splitting.
- [!] Task 2.2: Implement the central **Swarm Coordinator** to monitor the queue and dispatch tasks.

## Phase 3: Specialized Parallel Workers 🔄 🔄 🔄 🔄 🔄 ❌
- [!] Task 3.1: Implement the **Classifier Worker** to route files to the correct specialized agents.
- [!] Task 3.2: Implement the **Extraction & Vision Workers** for parallel text and image analysis.
- [!] Task 3.3: Implement the **Embedding Worker** with built-in provider rate-limit handling.
- [!] Task 3.4: Implement the **Synthesizer Worker** to merge document chunks into final summaries.

## Phase 4: Convergence & Graph Refinement 🔄 🔄 🔄 ❌
- [!] Task 4.1: Implement the **Entity Resolution Agent** to resolve duplicates in Neo4j.
- [!] Task 4.2: Implement the **Inference Agent** to discover hidden relationships in the graph.
- [!] Task 4.3: Implement the **Convergence Controller** to manage background refinement loops.

## Phase 5: UX & Validation 🔄 🔄 🔄 ❌
- [!] Task 5.1: Implement the **One-Click Bootstrap** logic to automate startup and DB verification.
- [!] Task 5.2: Update the **Files Explorer UI** to visualize real-time swarm throughput and chunk-level progress.
- [!] Task 5.3: Final cleanup: remove all Firebase packages and verify full local-first resilience.
