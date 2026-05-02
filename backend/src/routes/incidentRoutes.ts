import { Router } from "express";
import type { IncidentController } from "../controllers/incidentController.js";

export function createIncidentRoutes(controller: IncidentController): Router {
  const r = Router();
  r.get("/incidents/active", (req, res) => void controller.listActive(req, res));
  r.get("/incidents/closed", (req, res) => void controller.listClosed(req, res));
  r.get("/incidents/:id/signals", (req, res) => void controller.listSignals(req, res));
  r.get("/incidents/:id", (req, res) => void controller.getOne(req, res));
  r.patch("/incidents/:id/status", (req, res) => void controller.patchStatus(req, res));
  r.post("/incidents/:id/rca", (req, res) => void controller.postRca(req, res));
  return r;
}
