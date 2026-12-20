import { Request, Response, NextFunction } from "express";
import { HttpStatusCode } from "../constant/http-status-code";

interface Bucket {
  timestamps: number[];
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  message?: string;
  keyPrefix: string;
}) {
  const buckets = new Map<string, Bucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${options.keyPrefix}:${ip}`;
    const cutoff = now - options.windowMs;

    const bucket = buckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      const retryAfterSec = Math.ceil((bucket.timestamps[0] + options.windowMs - now) / 1000);
      res.setHeader("Retry-After", String(Math.max(1, retryAfterSec)));
      return res.status(HttpStatusCode.TOO_MANY_REQUESTS).json({
        message: options.message || "Too many requests. Please try again later.",
      });
    }

    bucket.timestamps.push(now);
    buckets.set(key, bucket);

    // Periodic lightweight cleanup to prevent unbounded memory growth
    if (buckets.size > 5000) {
      for (const [k, b] of buckets.entries()) {
        b.timestamps = b.timestamps.filter((ts) => ts > cutoff);
        if (b.timestamps.length === 0) buckets.delete(k);
      }
    }

    next();
  };
}
