import express from "express";
import { createServer as createViteServer } from "vite";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

// Load environment variables from .env file
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

import fileRoutes from "./server/routes/files.js";
import researchRoutes from "./server/routes/research.js";
import agentsRoutes from "./server/routes/agents.js";
import researchAgentRoutes from "./server/routes/research-agent.js";
import settingsRoutes from "./server/routes/settings.js";
import casesRoutes from "./server/routes/cases.js";
import statsRoutes from "./server/routes/stats.js";
import eventsRoutes from "./server/routes/events.js";
import entitiesRoutes from "./server/routes/entities.js";
import relationshipsRoutes from "./server/routes/relationships.js";
import graphRoutes from "./server/routes/graph.js";
import driveRoutes from "./server/routes/drive.js";
import scraperRoutes from "./server/routes/scraper.js";
import timelineRoutes from "./server/routes/timeline.js";
import annotationsRoutes from "./server/routes/annotations.js";
import autonomyRoutes from "./server/routes/autonomy.js";
import healthRoutes from "./server/routes/health.js";

// Import convergence and swarm services
import { startConvergenceEngine, getConvergenceStatus } from "./server/services/convergence/convergence-controller.js";
import { startCoordinator, getSwarmStatus } from "./server/services/swarm/coordinator.js";
import { startWorkers } from './server/services/swarm/workers.js';
import { runBootstrap, getSystemHealth } from "./server/services/bootstrap.js";
import { startAutonomyEngine } from "./server/services/autonomy/autonomy-controller.js";
import { startIterativeRefinementLoop, analyzeGraphQuality } from "./server/services/swarm/iterative-refinement-agent.js";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Run bootstrap checks before starting server
  console.log('\n🚀 Legal Discovery AI - Starting...\n');
  
  const bootstrapReport = await runBootstrap();
  
  if (!bootstrapReport.success) {
    console.error('❌ Bootstrap failed. Please check the errors above.');
    console.error('Warnings:', bootstrapReport.warnings);
    process.exit(1);
  }

  if (bootstrapReport.warnings.length > 0) {
    console.log('⚠️  Warnings:');
    bootstrapReport.warnings.forEach(w => console.log(`   - ${w}`));
  }

  if (bootstrapReport.recommendations.length > 0) {
    console.log('💡 Recommendations:');
    bootstrapReport.recommendations.forEach(r => console.log(`   - ${r}`));
  }

  console.log('✅ Bootstrap completed successfully\n');

  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // API routes
  app.use("/api/files", fileRoutes);
  app.use("/api/research", researchRoutes);
  app.use("/api/research-agent", researchAgentRoutes);
  app.use("/api/agents", agentsRoutes);
  app.use("/api/settings", settingsRoutes);
  app.use("/api/cases", casesRoutes);
  app.use("/api/stats", statsRoutes);
  app.use("/api/events", eventsRoutes);
  app.use("/api/entities", entitiesRoutes);
  app.use("/api/relationships", relationshipsRoutes);
  app.use("/api/graph", graphRoutes);
  app.use("/api/drive", driveRoutes);
  app.use("/api/scraper", scraperRoutes);
  app.use("/api/timeline", timelineRoutes);
  app.use("/api/annotations", annotationsRoutes);
  app.use("/api/autonomy", autonomyRoutes);
  app.use("/api/health", healthRoutes);

  // GET /api/graph/quality - Graph quality metrics
  app.get("/api/graph/quality", async (req, res) => {
    try {
      const caseId = req.query.caseId as string | undefined;
      const ownerId = 'local-user';
      
      const quality = await analyzeGraphQuality(ownerId);
      
      res.json({
        success: true,
        metrics: quality,
        timestamp: new Date().toISOString()
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/system/status
  // Returns comprehensive system status including swarm and convergence
  app.get("/api/system/status", (req, res) => {
    Promise.all([
      getSwarmStatus(),
      getConvergenceStatus()
    ]).then(([swarmStatus, convergenceStatus]) => {
      res.json({
        timestamp: new Date().toISOString(),
        swarm: swarmStatus,
        convergence: convergenceStatus,
        uptime: process.uptime()
      });
    }).catch(error => {
      res.status(500).json({ error: error.message });
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Production static file serving
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    
    // Start background services after a short delay
    setTimeout(() => {
      console.log('Starting background services...');
      startConvergenceEngine();
      startCoordinator();
      startWorkers();
      startAutonomyEngine();
      startIterativeRefinementLoop();
      console.log('All background services started');
      
      // Display worker pool configuration
      const workerCount = process.env.MAX_CONCURRENT_WORKERS || 5;
      console.log(`\n🔥 PARALLEL PROCESSING ENABLED`);
      console.log(`   Workers: ${workerCount} concurrent agents`);
      console.log(`   Tip: Set MAX_CONCURRENT_WORKERS in .env to adjust (1-20)\n`);
      
      // Display agent system status
      console.log(`🤖 MULTI-AGENT SYSTEM ENABLED`);
      console.log(`   Agents: Legal Research Agent with Memory System`);
      console.log(`   Scrapers: CourtListener, JudyRecords, LegInfo, PACER`);
      console.log(`   Endpoint: POST /api/research-agent/query\n`);
      
      // Display iterative refinement status
      console.log(`🔄 ITERATIVE REFINEMENT ENABLED`);
      console.log(`   Continuous graph quality improvement`);
      console.log(`   Auto-refines every 5 minutes when quality < 80%`);
      console.log(`   Manual trigger: POST /api/graph/refine\n`);
    }, 5000);
  });
}

startServer();
