import { Worker } from "bullmq";
import type { Redis } from "ioredis";
import { recordFailedDbWrite, recordSignalProcessed } from "../metrics/throughput.js";
import { SignalModel } from "../models/signal.js";
import { SIGNAL_QUEUE_NAME, type SignalJobPayload } from "../queues/signalQueue.js";
import type { AlertingRegistry } from "../services/alerting/AlertingStrategy.js";
import { resolveIncidentIdForSignal } from "../services/incidentDebounceService.js";
import type { SignalTimeseriesService } from "../services/signalTimeseriesService.js";
import { retry } from "../utils/retry.js";

export type SignalWorkerDeps = {
  onNewIncident: (incidentId: string) => Promise<void>;
  alerting: AlertingRegistry;
  timeseries: SignalTimeseriesService;
};

export function createSignalWorker(
  connection: Redis,
  debounceRedis: Redis,
  deps: SignalWorkerDeps,
): Worker<SignalJobPayload> {
  return new Worker<SignalJobPayload>(
    SIGNAL_QUEUE_NAME,
    async (job) => {
      console.log("Processing signal...");
      const data = job.data;
      const receivedAt = new Date(data.receivedAt);

      const incidentId = await resolveIncidentIdForSignal(
        debounceRedis,
        {
          componentId: data.componentId,
          severity: data.severity,
          receivedAt,
        },
        { onNewIncident: deps.onNewIncident },
      );

      try {
        await retry(() =>
          SignalModel.create({
            componentId: data.componentId,
            payload: {
              severity: data.severity,
              message: data.message,
              metadata: data.metadata ?? {},
            },
            incidentId,
            timestamp: receivedAt,
          }),
        );
      } catch (err) {
        recordFailedDbWrite();
        throw err;
      }

      await deps.timeseries.recordSignal(data.componentId, receivedAt);

      deps.alerting.notifySignal({
        componentId: data.componentId,
        severity: data.severity,
        message: data.message,
      });

      recordSignalProcessed();
    },
    { connection, concurrency: 20 },
  );
}
