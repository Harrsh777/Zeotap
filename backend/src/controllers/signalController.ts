import type { Request, Response } from "express";
import type { SignalService } from "../services/signalService.js";

export function createSignalController(signalService: SignalService) {
  return {
    postSignal: async (req: Request, res: Response): Promise<void> => {
      const result = await signalService.acceptSignal(req.body);
      if (!result.ok) {
        res.status(result.status).json(result.body);
        return;
      }
      res.status(202).json({ accepted: true });
    },
  };
}

export type SignalController = ReturnType<typeof createSignalController>;
