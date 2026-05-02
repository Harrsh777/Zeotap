import { z } from "zod";
import { recordSignalAccepted } from "../metrics/throughput.js";
import { SignalQueueProducer } from "../queues/signalProducer.js";
import type { SignalJobPayload } from "../queues/signalQueue.js";

const signalBodySchema = z.object({
  componentId: z.string().min(1),
  message: z.string().min(1),
  severity: z.string().min(1),
  metadata: z.record(z.unknown()).optional(),
});

export type AcceptSignalResult =
  | { ok: true }
  | {
      ok: false;
      status: 400;
      body: { error: string; details: ReturnType<z.ZodError<z.infer<typeof signalBodySchema>>["flatten"]> };
    }
  | {
      ok: false;
      status: 503;
      body: { error: string };
    };

export class SignalService {
  constructor(private readonly producer: SignalQueueProducer) {}

  async acceptSignal(rawBody: unknown): Promise<AcceptSignalResult> {
    const parsed = signalBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return {
        ok: false,
        status: 400,
        body: { error: "Invalid body", details: parsed.error.flatten() },
      };
    }

    const payload: SignalJobPayload = {
      ...parsed.data,
      receivedAt: new Date().toISOString(),
    };

    try {
      await this.producer.enqueue(payload);
    } catch (err) {
      console.error("[ims] failed to enqueue signal", err);
      return {
        ok: false,
        status: 503,
        body: { error: "Signal ingestion is temporarily unavailable" },
      };
    }
    recordSignalAccepted();
    return { ok: true };
  }
}
