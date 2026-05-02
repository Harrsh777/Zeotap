import type { Redis } from "ioredis";
import { SignalTimeseriesBucketModel } from "../models/signalTimeseriesBucket.js";

const REDIS_KEY_PREFIX = "ims:ts:signal:";
/** Keep hot buckets in Redis slightly beyond 24h so hourly rollups always hit Redis when possible. */
const REDIS_BUCKET_TTL_SEC = 60 * 60 * 50;

export type TimeseriesRangeParam = "1h" | "24h";

export type TimeseriesPoint = {
  timestamp: string;
  count: number;
};

export function unixMinuteBucket(ms: number): number {
  return Math.floor(ms / 60_000);
}

function redisCountKey(componentId: string, bucketMinute: number): string {
  return `${REDIS_KEY_PREFIX}${componentId}:${bucketMinute}`;
}

export class SignalTimeseriesService {
  constructor(private readonly redis: Redis) {}

  /**
   * Increment per-minute signal count (Redis INCR + Mongo upsert $inc).
   */
  async recordSignal(componentId: string, at: Date): Promise<void> {
    const bucketMinute = unixMinuteBucket(at.getTime());
    const key = redisCountKey(componentId, bucketMinute);
    const pipe = this.redis.pipeline();
    pipe.incr(key);
    pipe.expire(key, REDIS_BUCKET_TTL_SEC);
    await pipe.exec();

    await SignalTimeseriesBucketModel.updateOne(
      { componentId, bucketMinute },
      { $inc: { count: 1 } },
      { upsert: true },
    );
  }

  async getTimeseries(componentId: string, range: TimeseriesRangeParam): Promise<TimeseriesPoint[]> {
    const endMinute = unixMinuteBucket(Date.now());
    if (range === "1h") {
      const startMinute = endMinute - 59;
      const counts = await this.loadMinuteCounts(componentId, startMinute, endMinute);
      const points: TimeseriesPoint[] = [];
      for (let b = startMinute; b <= endMinute; b += 1) {
        points.push({
          timestamp: new Date(b * 60_000).toISOString(),
          count: counts.get(b) ?? 0,
        });
      }
      return points;
    }

    const startMinute = endMinute - 24 * 60 + 1;
    const counts = await this.loadMinuteCounts(componentId, startMinute, endMinute);
    const points: TimeseriesPoint[] = [];
    for (let h = 0; h < 24; h += 1) {
      const hourStartMinute = startMinute + h * 60;
      const hourEndMinute = Math.min(hourStartMinute + 59, endMinute);
      let sum = 0;
      for (let b = hourStartMinute; b <= hourEndMinute; b += 1) {
        sum += counts.get(b) ?? 0;
      }
      points.push({
        timestamp: new Date(hourStartMinute * 60_000).toISOString(),
        count: sum,
      });
    }
    return points;
  }

  /** Sum signal counts across every component (Mongo aggregate per minute bucket). */
  async getTimeseriesAllComponents(range: TimeseriesRangeParam): Promise<TimeseriesPoint[]> {
    const endMinute = unixMinuteBucket(Date.now());
    if (range === "1h") {
      const startMinute = endMinute - 59;
      const counts = await this.loadAllComponentsMinuteCounts(startMinute, endMinute);
      const points: TimeseriesPoint[] = [];
      for (let b = startMinute; b <= endMinute; b += 1) {
        points.push({
          timestamp: new Date(b * 60_000).toISOString(),
          count: counts.get(b) ?? 0,
        });
      }
      return points;
    }

    const startMinute = endMinute - 24 * 60 + 1;
    const counts = await this.loadAllComponentsMinuteCounts(startMinute, endMinute);
    const points: TimeseriesPoint[] = [];
    for (let h = 0; h < 24; h += 1) {
      const hourStartMinute = startMinute + h * 60;
      const hourEndMinute = Math.min(hourStartMinute + 59, endMinute);
      let sum = 0;
      for (let b = hourStartMinute; b <= hourEndMinute; b += 1) {
        sum += counts.get(b) ?? 0;
      }
      points.push({
        timestamp: new Date(hourStartMinute * 60_000).toISOString(),
        count: sum,
      });
    }
    return points;
  }

  private async loadMinuteCounts(
    componentId: string,
    startMinute: number,
    endMinute: number,
  ): Promise<Map<number, number>> {
    const bucketMinutes: number[] = [];
    for (let b = startMinute; b <= endMinute; b += 1) {
      bucketMinutes.push(b);
    }

    const keys = bucketMinutes.map((b) => redisCountKey(componentId, b));
    const redisValues =
      keys.length === 0 ? [] : ((await this.redis.mget(...keys)) as (string | null)[]);

    const result = new Map<number, number>();
    const missingForMongo: number[] = [];

    bucketMinutes.forEach((b, i) => {
      const raw = redisValues[i];
      if (raw !== null && raw !== undefined) {
        const n = Number.parseInt(raw, 10);
        result.set(b, Number.isFinite(n) ? n : 0);
      } else {
        missingForMongo.push(b);
      }
    });

    if (missingForMongo.length > 0) {
      const docs = await SignalTimeseriesBucketModel.find({
        componentId,
        bucketMinute: { $in: missingForMongo },
      })
        .select({ bucketMinute: 1, count: 1 })
        .lean();

      for (const d of docs) {
        result.set(d.bucketMinute, d.count);
      }
      for (const b of missingForMongo) {
        if (!result.has(b)) result.set(b, 0);
      }
    }

    return result;
  }

  private async loadAllComponentsMinuteCounts(
    startMinute: number,
    endMinute: number,
  ): Promise<Map<number, number>> {
    const agg = await SignalTimeseriesBucketModel.aggregate<{ _id: number; count: number }>([
      { $match: { bucketMinute: { $gte: startMinute, $lte: endMinute } } },
      { $group: { _id: "$bucketMinute", count: { $sum: "$count" } } },
      { $sort: { _id: 1 } },
    ]);

    const result = new Map<number, number>();
    for (const row of agg) {
      result.set(row._id, row.count);
    }
    for (let b = startMinute; b <= endMinute; b += 1) {
      if (!result.has(b)) result.set(b, 0);
    }
    return result;
  }
}
