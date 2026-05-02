const METRICS_WINDOW_SEC = 5;

let acceptedSignals = 0;
let processedSignals = 0;
let incidentsCreated = 0;
let failedDbWrites = 0;
let interval: ReturnType<typeof setInterval> | undefined;

export function recordSignalAccepted(): void {
  acceptedSignals += 1;
}

export function recordSignalProcessed(): void {
  processedSignals += 1;
}

export function recordIncidentCreated(): void {
  incidentsCreated += 1;
}

export function recordFailedDbWrite(): void {
  failedDbWrites += 1;
}

export function startThroughputReporter(): void {
  if (interval) return;
  interval = setInterval(() => {
    const window = METRICS_WINDOW_SEC;
    const acceptedRate = acceptedSignals / window;
    const processedRate = processedSignals / window;
    console.log(
      `[ims] metrics (${window}s): signals processed ${processedRate.toFixed(1)}/s | accepted ${acceptedRate.toFixed(1)}/s | incidents created ${incidentsCreated} | failed DB writes ${failedDbWrites}`,
    );
    acceptedSignals = 0;
    processedSignals = 0;
    incidentsCreated = 0;
    failedDbWrites = 0;
  }, METRICS_WINDOW_SEC * 1000);
}

export function stopThroughputReporter(): void {
  if (interval) {
    clearInterval(interval);
    interval = undefined;
  }
}
