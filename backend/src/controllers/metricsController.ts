import type { Request, Response } from "express";
import { z } from "zod";
import type { SignalTimeseriesService } from "../services/signalTimeseriesService.js";

const querySchema = z.object({
  /** Use `all` to sum counts across every component (Mongo aggregate). */
  componentId: z.union([z.literal("all"), z.string().min(1).max(256)]),
  range: z.enum(["1h", "24h"]).default("1h"),
});

export function createMetricsController(timeseries: SignalTimeseriesService) {
  return {
    getTimeseries: async (req: Request, res: Response): Promise<void> => {
      const parsed = querySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid query",
          details: parsed.error.flatten(),
        });
        return;
      }
      const { componentId, range } = parsed.data;
      const series =
        componentId === "all"
          ? await timeseries.getTimeseriesAllComponents(range)
          : await timeseries.getTimeseries(componentId, range);
      res.status(200).json(series);
    },
  };
}

export type MetricsController = ReturnType<typeof createMetricsController>;
