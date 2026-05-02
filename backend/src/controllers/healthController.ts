import type { Request, Response } from "express";
import type { HealthService } from "../services/healthService.js";

export function createHealthController(healthService: HealthService) {
  return {
    getHealth: async (_req: Request, res: Response): Promise<void> => {
      const report = await healthService.getReport();
      res.status(report.ok ? 200 : 503).json({
        status: report.ok ? "healthy" : "degraded",
        checks: report.checks,
        service: report.service,
      });
    },
  };
}

export type HealthController = ReturnType<typeof createHealthController>;
