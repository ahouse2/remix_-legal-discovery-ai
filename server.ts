import express from "express";
import { createServer as createViteServer } from "vite";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

import authRoutes from "./server/routes/auth.js";
import fileRoutes from "./server/routes/files.js";
import researchRoutes from "./server/routes/research.js";
import agentsRoutes from "./server/routes/agents.js";
import settingsRoutes from "./server/routes/settings.js";
import casesRoutes from "./server/routes/cases.js";
import statsRoutes from "./server/routes/stats.js";
import eventsRoutes from "./server/routes/events.js";
import entitiesRoutes from "./server/routes/entities.js";
import relationshipsRoutes from "./server/routes/relationships.js";
import graphRoutes from "./server/routes/graph.js";

// Import convergence and swarm services
import { startConvergenceEngine, getConvergenceStatus } from "./server/services/convergence/convergence-controller.js";
import { startCoordinator, getSwarmStatus } from "./server/services/swarm/coordinator.js";
import { runBootstrap, getSystemHealth } from "./server/services/bootstrap.js";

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
  app.use(express.json());

  // API routes
  app.use("/api/auth", authRoutes);
  app.use("/api/files", fileRoutes);
  app.use("/api/research", researchRoutes);
  app.use("/api/agents", agentsRoutes);
  app.use("/api/settings", settingsRoutes);
  app.use("/api/cases", casesRoutes);
  app.use("/api/stats", statsRoutes);
  app.use("/api/events", eventsRoutes);
  app.use("/api/entities", entitiesRoutes);
  app.use("/api/relationships", relationshipsRoutes);
  app.use("/api/graph", graphRoutes);

  app.get("/api/health", (req, res) => {
    Promise.resolve(getSystemHealth()).then(health => {
      res.json({ 
        status: "ok", 
        timestamp: new Date().toISOString(),
        health,
        env: {
          hasClientId: !!process.env.GOOGLE_CLIENT_ID,
          hasClientSecret: !!process.env.GOOGLE_CLIENT_SECRET,
          hasAppUrl: !!process.env.APP_URL
        }
      });
    }).catch(error => {
      res.status(500).json({ error: error.message });
    });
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
      console.log('Background services started');
    }, 5000);
  });
}

startServer();
