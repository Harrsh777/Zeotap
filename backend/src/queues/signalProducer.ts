import { randomUUID } from "node:crypto";
import type { Queue } from "bullmq";
import type { SignalJobPayload } from "./signalQueue.js";

const JOB_NAME = "process-signal";

/** Standalone producer function (adds one job to `signalQueue`). */
export async function enqueueSignalJob(
  queue: Queue<SignalJobPayload>,
  payload: SignalJobPayload,
): Promise<void> {
  // BullMQ forbids ":" in custom jobId (ISO timestamps would break enqueue).
  await queue.add(JOB_NAME, payload, { jobId: randomUUID() });
}

/**
 * BullMQ producer: enqueue-only. Persistence runs in workers.
 */
export class SignalQueueProducer {
  constructor(private readonly queue: Queue<SignalJobPayload>) {}

  async enqueue(payload: SignalJobPayload): Promise<void> {
    await enqueueSignalJob(this.queue, payload);
  }
}
