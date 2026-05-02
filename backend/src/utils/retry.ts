function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type RetryOptions = {
  /** Retries after the first failure (default 3 → four attempts total). */
  maxRetries?: number;
  /** Backoff delay after attempt `i` fails: `baseDelayMs * 2^i`. */
  baseDelayMs?: number;
};

/**
 * Retries a flaky DB operation with exponential backoff.
 * Defaults match IMS rubric: up to 3 retries, exponential backoff.
 */
export async function retry<T>(fn: () => Promise<T>, options?: RetryOptions): Promise<T> {
  const maxRetries = options?.maxRetries ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 50;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries) {
        throw lastError;
      }
      await sleep(baseDelayMs * 2 ** attempt);
    }
  }
  throw lastError;
}
