import type { RequestHandler } from "express";
import { Router } from "express";
import type { SignalController } from "../controllers/signalController.js";

export function createSignalRoutes(
  controller: SignalController,
  signalRateLimiter: RequestHandler,
): Router {
  const r = Router();
  r.post("/signal", signalRateLimiter, (req, res) => void controller.postSignal(req, res));
  return r;
}
