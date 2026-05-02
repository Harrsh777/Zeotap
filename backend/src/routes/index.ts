import type { RequestHandler } from "express";
import { Router } from "express";
import type { HealthController } from "../controllers/healthController.js";
import type { IncidentController } from "../controllers/incidentController.js";
import type { MetricsController } from "../controllers/metricsController.js";
import type { SignalController } from "../controllers/signalController.js";
import { createApiRouter } from "./apiRouter.js";
import { createHealthRoutes } from "./healthRoutes.js";
import { createMetricsRoutes } from "./metricsRoutes.js";

export type RootRoutesOptions = {
  signalRateLimiter: RequestHandler;
};

export function createRootRoutes(
  controllers: {
    health: HealthController;
    signal: SignalController;
    incident: IncidentController;
    metrics: MetricsController;
  },
  options: RootRoutesOptions,
): Router {
  const root = Router();
  root.use(createHealthRoutes(controllers.health));
  root.use("/metrics", createMetricsRoutes(controllers.metrics));
  root.use(
    "/api",
    createApiRouter({ signal: controllers.signal, incident: controllers.incident }, options),
  );
  return root;
}