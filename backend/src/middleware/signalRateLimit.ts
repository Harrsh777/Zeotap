import type { RequestHandler } from "express";
import rateLimit from "express-rate-limit";

/**
 * Sliding window per second: `max` requests per `windowMs` (1s).
 * Pass `0` to disable rate limiting (e.g. load testing).
 */
export function createSignalIngestRateLimiter(requestsPerSecond: number): RequestHandler {
  if (requestsPerSecond <= 0) {
    return (_req, _res, next) => {
      next();
    };
  }

  return rateLimit({
    windowMs: 1000,
    max: requestsPerSecond,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many signals, slow down" },
  });
}
