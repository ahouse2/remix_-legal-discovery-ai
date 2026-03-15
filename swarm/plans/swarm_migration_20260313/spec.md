# Spec: Orchestrated Swarm & SQLite Migration

## Overview
This project replaces the Firebase backend with a local-first SQLite architecture to enable a "one-click launch" and persistent processing state. It introduces a multi-agent swarm to parallelize document processing (OCR, extraction, embeddings) and a background convergence engine to iteratively refine the Neo4j knowledge graph.

## Functional Requirements
- **FR1: SQLite Substrate Migration:** Migrate all case and file metadata from Firestore to a local SQLite database (`better-sqlite3`).
- **FR2: Single-User Mode:** Remove Firebase Auth and middleware in favor of a direct local access pattern.
- **FR3: Swarm Coordination:** Implement a `TaskBoard` in SQLite to track document chunks and agent assignments.
- **FR4: Specialized Parallel Workers:** Implement parallel workers for Classification, OCR/Vision, Text Extraction, and Embedding generation.
- **FR5: Chunk-Level Resumption:** Ensure processing can resume from the last completed chunk after any interruption.
- **FR6: Convergence Refinement Engine:** Implement background agents that iteratively sweep the Neo4j graph to resolve entities and infer relationships until stable.
- **FR7: Bootstrap/One-Click Logic:** Automate database initialization and dependency verification on startup.

## Non-Functional Requirements
- **NFR1: Performance:** Parallel processing must be significantly faster than the current sequential implementation.
- **NFR2: Resiliency:** Zero data loss or work duplication upon system crash/restart.
- **NFR3: Simplicity:** Reduce external service dependencies (removing Firebase).

## Acceptance Criteria
- [ ] Application starts successfully with `npm run dev` without requiring Firebase configuration.
- [ ] Existing Firebase logic is fully decoupled and dependencies are removed from `package.json`.
- [ ] Processing a large folder distributes work across multiple parallel agents.
- [ ] Closing and restarting the app mid-process resumes work from the exact interrupted chunk.
- [ ] Neo4j graph shows automated entity resolution and inferred relationships after convergence sweeps.

## Out of Scope
- Multi-user authentication or role-based access control.
- Synchronization of the local SQLite database to cloud storage.
- Replacement of Neo4j (will remain the primary graph substrate).
