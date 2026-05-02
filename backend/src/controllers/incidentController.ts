import type { Request, Response } from "express";
import type { IncidentStatus } from "@prisma/client";
import { z } from "zod";
import type { IncidentService } from "../services/incidentService.js";

const trimmedNonEmpty = z
  .string()
  .transform((s) => s.trim())
  .pipe(z.string().min(1, "Cannot be empty or whitespace-only"));

const rcaBodySchema = z.object({
  category: trimmedNonEmpty,
  fixApplied: trimmedNonEmpty,
  preventionSteps: trimmedNonEmpty,
  incidentStart: z.string().min(1),
  incidentEnd: z.string().min(1),
});

const statusBodySchema = z.discriminatedUnion("status", [
  z.object({
    status: z.enum(["OPEN", "INVESTIGATING", "RESOLVED"]),
  }),
  z.object({
    status: z.literal("CLOSED"),
    rca: rcaBodySchema,
  }),
]);

export function createIncidentController(incidentService: IncidentService) {
  return {
    listActive: async (_req: Request, res: Response): Promise<void> => {
      const data = await incidentService.getActiveForDashboard();
      res.json(data);
    },

    listClosed: async (req: Request, res: Response): Promise<void> => {
      const raw = req.query.limit;
      const n = typeof raw === "string" ? Number.parseInt(raw, 10) : Number.NaN;
      const limit = Number.isFinite(n) ? n : 50;
      const data = await incidentService.listClosedForDashboard(limit);
      res.json(data);
    },

    getOne: async (req: Request, res: Response): Promise<void> => {
      const result = await incidentService.getById(req.params.id as string);
      if (!result.ok) {
        res.status(result.status).json(result.body);
        return;
      }
      res.json(result.data);
    },

    listSignals: async (req: Request, res: Response): Promise<void> => {
      const result = await incidentService.listSignalsForIncident(req.params.id as string);
      if (!result.ok) {
        res.status(result.status).json(result.body);
        return;
      }
      res.json({ signals: result.data });
    },

    patchStatus: async (req: Request, res: Response): Promise<void> => {
      const parsed = statusBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
        return;
      }
      const body = parsed.data;
      const closeRca = body.status === "CLOSED" ? body.rca : undefined;
      const result = await incidentService.transitionStatus(
        req.params.id as string,
        body.status as IncidentStatus,
        closeRca,
      );
      if (!result.ok) {
        res.status(result.status).json(result.body);
        return;
      }
      res.json(result.data);
    },

    postRca: async (req: Request, res: Response): Promise<void> => {
      const parsed = rcaBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
        return;
      }
      const result = await incidentService.upsertRca(req.params.id as string, parsed.data);
      if (!result.ok) {
        res.status(result.status).json(result.body);
        return;
      }
      res.status(201).json(result.data);
    },
  };
}

export type IncidentController = ReturnType<typeof createIncidentController>;
