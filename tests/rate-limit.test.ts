import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { rateLimit } from "../src/core/rate-limit.js";

const appWithLimit = (limit: number) =>
  new Hono().use(rateLimit({ limit, windowMs: 60_000, trustProxy: true })).get("/", (c) => c.text("ok"));

const from = (ip: string) => ({ headers: { "X-Forwarded-For": ip } });

describe("rateLimit", () => {
  it("answers 429 once an IP passes the limit", async () => {
    const app = appWithLimit(2);
    expect((await app.request("/", from("1.1.1.1"))).status).toBe(200);
    expect((await app.request("/", from("1.1.1.1"))).status).toBe(200);

    const blocked = await app.request("/", from("1.1.1.1"));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("60");
    expect(await blocked.json()).toMatchObject({ error: { code: "RATE_LIMITED" } });
  });

  it("counts each IP separately", async () => {
    const app = appWithLimit(1);
    expect((await app.request("/", from("2.2.2.2"))).status).toBe(200);
    expect((await app.request("/", from("3.3.3.3"))).status).toBe(200);
  });

  it("reports the remaining requests", async () => {
    const res = await appWithLimit(5).request("/", from("4.4.4.4"));
    expect(res.headers.get("RateLimit-Remaining")).toBe("4");
  });
});
