import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context, MiddlewareHandler } from "hono";
import { errorBody } from "./errors.js";

interface Options {
  limit: number;
  windowMs: number;
  trustProxy: boolean;
}

function clientIp(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
  }
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown"; // no socket, e.g. app.request() in tests
  }
}

/** Fixed-window limit per IP, kept in memory. Answers 429 with Retry-After once the limit is passed. */
export function rateLimit({ limit, windowMs, trustProxy }: Options): MiddlewareHandler {
  const windows = new Map<string, { count: number; resetAt: number }>();

  return async (c, next) => {
    const now = Date.now();
    if (windows.size > 10_000) {
      for (const [ip, w] of windows) if (w.resetAt <= now) windows.delete(ip);
    }

    const ip = clientIp(c, trustProxy);
    let window = windows.get(ip);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + windowMs };
      windows.set(ip, window);
    }
    window.count++;

    const resetSeconds = Math.ceil((window.resetAt - now) / 1000);
    c.header("RateLimit-Limit", String(limit));
    c.header("RateLimit-Remaining", String(Math.max(0, limit - window.count)));
    c.header("RateLimit-Reset", String(resetSeconds));

    if (window.count > limit) {
      c.header("Retry-After", String(resetSeconds));
      return c.json(errorBody("RATE_LIMITED", `Too many requests, try again in ${resetSeconds}s`), 429);
    }
    await next();
  };
}
