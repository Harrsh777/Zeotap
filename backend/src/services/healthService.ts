import type { Redis } from "ioredis";
import mongoose from "mongoose";
import { prisma } from "../config/prisma.js";

export type HealthReport = {
  ok: boolean;
  checks: Record<string, string>;
  service: string;
};

export class HealthService {
  constructor(private readonly redis: Redis) {}

  async getReport(): Promise<HealthReport> {
    const checks: Record<string, string> = {};

    try {
      await this.redis.ping();
      checks.redis = "ok";
    } catch {
      checks.redis = "error";
    }

    try {
      checks.mongo =
        mongoose.connection.readyState === 1 ? "ok" : `state_${mongoose.connection.readyState}`;
    } catch {
      checks.mongo = "error";
    }

    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.postgres = "ok";
    } catch {
      checks.postgres = "error";
    }

    const ok = checks.redis === "ok" && checks.mongo === "ok" && checks.postgres === "ok";
    return {
      ok,
      checks,
      service: "ims-backend",
    };
  }
}
