// Hits the real AniList and ani.zip APIs. Run with `pnpm test:live` to catch upstream changes.
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

const FRIEREN = 154587;

const get = async (path: string) => {
  const res = await app.request(path);
  expect(res.status).toBe(200);
  return res.json() as Promise<Record<string, unknown> & unknown[]>;
};

describe("live", () => {
  it("search finds Frieren", async () => {
    const body = await get("/anime/search?q=frieren");
    expect(body.results).toContainEqual(expect.objectContaining({ id: FRIEREN }));
  });

  it("info and episodes load", async () => {
    expect(await get(`/anime/${FRIEREN}`)).toMatchObject({ id: FRIEREN, format: "TV" });
    const episodes = await get(`/anime/${FRIEREN}/episodes`);
    expect(episodes.length).toBeGreaterThanOrEqual(28);
    expect(episodes[0]).toMatchObject({ number: 1 });
  });

  it("lists load", async () => {
    for (const path of ["/anime/trending", "/anime/recent"]) {
      expect((await get(path)).results).not.toHaveLength(0);
    }
    expect(await get("/anime/schedule?days=1")).toBeInstanceOf(Array);
    expect(await get("/anime/genres")).toContain("Action");
  });
});
