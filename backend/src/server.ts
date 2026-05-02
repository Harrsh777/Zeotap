import { loadEnv } from "./config/env.js";
import { createRedisConnection } from "./config/redis.js";
import { connectMongo, disconnectMongo } from "./config/mongo.js";
import { prisma } from "./config/prisma.js";
import { createSignalQueue } from "./queues/signalQueue.js";
import { SignalQueueProducer } from "./queues/signalProducer.js";
import { SignalService } from "./services/signalService.js";
import { HealthService } from "./services/healthService.js";
import { createSignalController } from "./controllers/signalController.js";
import { createHealthController } from "./controllers/healthController.js";
import { createIncidentController } from "./controllers/incidentController.js";
import { createMetricsController } from "./controllers/metricsController.js";
import {
  AlertingRegistry,
  CriticalConsoleAlertStrategy,
  DefaultComponentAlertStrategyResolver,
  MediumConsoleAlertStrategy,
  NormalLogAlertStrategy,
  WarningConsoleAlertStrategy,
} from "./services/alerting/AlertingStrategy.js";
import { createSignalIngestRateLimiter } from "./middleware/signalRateLimit.js";
import { ActiveIncidentsCache } from "./services/activeIncidentsCache.js";
import { IncidentService } from "./services/incidentService.js";
import { SignalTimeseriesService } from "./services/signalTimeseriesService.js";
import { createSignalWorker } from "./workers/signalWorker.js";
import { createApp } from "./app.js";
import { startThroughputReporter, stopThroughputReporter } from "./metrics/throughput.js";

async function main(): Promise<void> {
  const env = loadEnv();
  const redis = createRedisConnection(env);
  const queueConnection = redis.duplicate();
  const workerConnection = redis.duplicate();

  await connectMongo(env);
  await prisma.$connect();

  const activeIncidentsCache = new ActiveIncidentsCache(redis);
  const incidentService = new IncidentService(activeIncidentsCache);
  const alerting = new AlertingRegistry(
    new DefaultComponentAlertStrategyResolver(
      new CriticalConsoleAlertStrategy(),
      new WarningConsoleAlertStrategy(),
      new MediumConsoleAlertStrategy(),
      new NormalLogAlertStrategy(),
    ),
  );

  const queue = createSignalQueue(queueConnection);
  const producer = new SignalQueueProducer(queue);
  const signalService = new SignalService(producer);
  const healthService = new HealthService(redis);

  const signalController = createSignalController(signalService);
  const healthController = createHealthController(healthService);
  const incidentController = createIncidentController(incidentService);
  const signalTimeseriesService = new SignalTimeseriesService(redis);
  const metricsController = createMetricsController(signalTimeseriesService);

  const worker = createSignalWorker(workerConnection, redis, {
    onNewIncident: (id) => activeIncidentsCache.hydrateFromDbById(id),
    alerting,
    timeseries: signalTimeseriesService,
  });
  const signalRateLimiter = createSignalIngestRateLimiter(env.SIGNAL_RATE_LIMIT_RPS);
  const app = createApp(
    {
      health: healthController,
      signal: signalController,
      incident: incidentController,
      metrics: metricsController,
    },
    { signalRateLimiter },
  );
  worker.on("failed", (job, err) => {
    console.error("[ims] job failed", job?.id, err);
  });

  startThroughputReporter();
  const server = app.listen(env.PORT, () => {
    console.log(`[ims] API listening on http://localhost:${env.PORT}`);
    console.log(
      `[ims] Signal rate limit: ${env.SIGNAL_RATE_LIMIT_RPS <= 0 ? "disabled" : `${env.SIGNAL_RATE_LIMIT_RPS} req/s`}`,
    );
    console.log(`[ims] Health: http://localhost:${env.PORT}/health`);
    console.log(`[ims] Signal ingest: POST http://localhost:${env.PORT}/api/signal`);
    console.log(`[ims] Timeseries: GET http://localhost:${env.PORT}/metrics/timeseries?componentId=…&range=1h|24h`);
    console.log(`[ims] Active incidents (cache): GET http://localhost:${env.PORT}/api/incidents/active`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[ims] ${signal} received, shutting down…`);
    stopThroughputReporter();
    server.close();
    await worker.close();
    await queue.close();
    await queueConnection.quit();
    await workerConnection.quit();
    await redis.quit();
    await disconnectMongo();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
