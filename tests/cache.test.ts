import { describe, expect, it, vi } from "vitest";
import { cached, MemoryCache } from "../src/core/cache.js";

describe("MemoryCache", () => {
  it("expires entries after their TTL", async () => {
    vi.useFakeTimers();
    const cache = new MemoryCache();
    await cache.set("k", 1, 10);
    expect(await cache.get("k")).toBe(1);
    vi.advanceTimersByTime(10_001);
    expect(await cache.get("k")).toBeUndefined();
    vi.useRealTimers();
  });

  it("evicts the oldest entry when full", async () => {
    const cache = new MemoryCache(2);
    await cache.set("a", 1, 60);
    await cache.set("b", 2, 60);
    await cache.set("c", 3, 60);
    expect(await cache.get("a")).toBeUndefined();
    expect(await cache.get("c")).toBe(3);
  });
});

describe("cached", () => {
  it("runs the loader once for concurrent requests of the same key", async () => {
    const load = vi.fn(async () => "value");
    const results = await Promise.all([cached("same", 60, load), cached("same", 60, load)]);
    expect(results).toEqual(["value", "value"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("does not cache failures", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce("ok");
    await expect(cached("flaky", 60, load)).rejects.toThrow("boom");
    expect(await cached("flaky", 60, load)).toBe("ok");
  });
});
