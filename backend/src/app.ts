import type { RequestHandler } from "express";
import express from "express";
import cors from "cors";
import type { HealthController } from "./controllers/healthController.js";
import type { IncidentController } from "./controllers/incidentController.js";
import type { MetricsController } from "./controllers/metricsController.js";
import type { SignalController } from "./controllers/signalController.js";
import { createRootRoutes } from "./routes/index.js";

export type AppControllers = {
  health: HealthController;
  signal: SignalController;
  incident: IncidentController;
  metrics: MetricsController;
};

export type CreateAppOptions = {
  signalRateLimiter: RequestHandler;
};

export function createApp(controllers: AppControllers, options: CreateAppOptions): express.Express {
  const app = express();
  app.use(
    cors({
      origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "512kb" }));
  app.use(createRootRoutes(controllers, options));
  return app;
}
