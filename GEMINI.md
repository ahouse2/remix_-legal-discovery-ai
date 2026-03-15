# GEMINI.md - Remix: Legal Discovery AI

## Project Overview
**Remix: Legal Discovery AI** is a comprehensive legal discovery platform designed to analyze, organize, and visualize case evidence. The application integrates with Google Drive to ingest documents (PDF, DOCX, Text), uses AI (Gemini, Ollama, OpenRouter) for entity extraction and document analysis, and stores relationship data in a Neo4j knowledge graph.

### Key Technologies
- **Frontend:** React 19, Vite, Tailwind CSS, Radix UI, Framer Motion, Recharts, React Router 7.
- **Backend:** Node.js Express server (run with `tsx`).
- **Database:** 
  - **Firebase/Firestore:** Case management, user authentication, and file metadata.
  - **Neo4j:** Knowledge graph for entities and relationships.
  - **SQLite:** Local storage via `better-sqlite3`.
- **AI/LLM:** Gemini (Google GenAI), Ollama (local LLM), OpenRouter.
- **Integration:** Google Drive API for document syncing.

### Architecture
- `src/`: React frontend application.
  - `pages/`: Application views (Dashboard, Timeline, Graph, Files, etc.).
  - `components/`: Reusable UI components.
  - `context/`: React Context providers for Auth and Case management.
- `server/`: Express backend.
  - `routes/`: API endpoints for various features.
  - `services/`: Core logic for DB access, LLM interactions, and Google Drive integration.
- `server.ts`: Main entry point that starts the Express server and integrates Vite middleware for development.

## Building and Running

### Prerequisites
- Node.js (v18+)
- Neo4j instance (local or remote)
- Firebase project credentials
- Gemini API Key (or Ollama/OpenRouter)

### Setup
1.  **Install dependencies:**
    ```bash
    npm install
    ```
2.  **Environment Variables:**
    Create a `.env` file based on `.env.example` and fill in:
    - `GEMINI_API_KEY`
    - `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD`
    - Firebase credentials (see `firebase-applet-config.json`)
    - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (for Drive integration)

### Running Locally
- **Development Mode:**
  ```bash
  npm run dev
  ```
  This command runs `tsx server.ts`, which starts the backend and proxies frontend requests through Vite.

- **Production Build:**
  ```bash
  npm run build
  ```
  Generates static files in the `dist/` directory.

- **Linting/Type Checking:**
  ```bash
  npm run lint
  ```

## Development Conventions

### Coding Style
- **TypeScript:** The entire project uses TypeScript for type safety.
- **React Components:** Prefer functional components with hooks.
- **Styling:** Use Tailwind CSS for all styling. Components follow a design system built on top of Radix UI primitives.
- **API Routes:** Backend routes follow a modular structure in `server/routes/`.

### AI Integration
- LLM logic is centralized in `server/services/llm.ts`.
- Supports multiple providers (Gemini, OpenRouter, Ollama).
- Prompts for graph extraction and refinement are defined as constants in the service file.

### Data Management
- Use `AuthContext` for user session management.
- Use `CasesContext` for managing the currently selected legal case.
- Graph data is visualized using `react-force-graph-2d`.

### Testing
- Manual test scripts are located in the root directory (e.g., `test-admin-auth.ts`, `test-firestore-client.ts`).
- Run them using `tsx <filename>`.
