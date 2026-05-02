import { Queue } from "bullmq";
import type { Redis } from "ioredis";

/** Default BullMQ queue for signal processing jobs. */
export const SIGNAL_QUEUE_NAME = "signalQueue";

export type SignalJobPayload = {
  componentId: string;
  severity: string;
  message: string;
  metadata?: Record<string, unknown>;
  receivedAt: string;
};

export function createSignalQueue(connection: Redis): Queue<SignalJobPayload> {
  return new Queue<SignalJobPayload>(SIGNAL_QUEUE_NAME, {
    connection,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 5000 },
    },
  });
}
