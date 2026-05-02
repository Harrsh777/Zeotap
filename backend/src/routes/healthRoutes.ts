import { Router } from "express";
import type { HealthController } from "../controllers/healthController.js";

export function createHealthRoutes(controller: HealthController): Router {
  const r = Router();
  r.get("/health", (req, res) => void controller.getHealth(req, res));
  return r;
}
