import { Router } from "express";
import type { MetricsController } from "../controllers/metricsController.js";

export function createMetricsRoutes(controller: MetricsController): Router {
  const r = Router();
  r.get("/timeseries", (req, res, next) => {
    void controller.getTimeseries(req, res).catch(next);
  });
  return r;
}
