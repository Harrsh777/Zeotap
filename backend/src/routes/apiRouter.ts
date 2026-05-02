import type { RequestHandler } from "express";
import { Router } from "express";
import type { IncidentController } from "../controllers/incidentController.js";
import type { SignalController } from "../controllers/signalController.js";
import { createIncidentRoutes } from "./incidentRoutes.js";
import { createSignalRoutes } from "./signalRoutes.js";

export type ApiRouterOptions = {
  signalRateLimiter: RequestHandler;
};

export function createApiRouter(
  controllers: {
    signal: SignalController;
    incident: IncidentController;
  },
  options: ApiRouterOptions,
): Router {
  const api = Router();
  api.use(createSignalRoutes(controllers.signal, options.signalRateLimiter));
  api.use(createIncidentRoutes(controllers.incident));
  return api;
}
