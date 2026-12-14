import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { buildEmbedUrl } from "../src/meta/aniembed.js";

const json = (data: unknown, status = 200) => Response.json(data, { status });

/** ani.zip mapping with episodes 1–3 aired and episode 4 airing in the future. */
const aniZip = {
  episodes: {
    "1": { airDateUtc: "2024-01-01T00:00:00Z" },
    "2": { airDateUtc: "2024-01-08T00:00:00Z" },
    "3": { airDateUtc: "2024-01-15T00:00:00Z" },
    "4": { airDateUtc: "2999-01-01T00:00:00Z" },
    S1: { airDateUtc: "2024-02-01T00:00:00Z" },
  },
};

/** Episodes also load the anime from AniList, so answer both. */
const media = { id: 0, title: {}, format: "TV", status: "RELEASING", genres: [], nextAiringEpisode: null };

function mockAniZip() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (url.includes("ani.zip") ? json(aniZip) : json({ data: { Media: media } }))),
  );
}

const embed = (path: string) => app.request(`/anime/${path}`);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("buildEmbedUrl", () => {
  it("only sets the navigation flags when no options are given", () => {
    expect(buildEmbedUrl(1, 2, { hasPrev: true, hasNext: false })).toBe(
      "https://aniembed.se/e/1/2?hasPrev=1&hasNext=0",
    );
  });

  it("encodes every option", () => {
    const url = new URL(
      buildEmbedUrl(5, 7, { lang: "dub", autoplay: false, t: 90, hasPrev: false, hasNext: true }),
    );
    expect(url.origin + url.pathname).toBe("https://aniembed.se/e/5/7");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      lang: "dub",
      autoplay: "0",
      t: "90",
      hasPrev: "0",
      hasNext: "1",
    });
  });
});

describe("GET /anime/:id/episodes/:episode/embed", () => {
  it("returns the embed for a middle episode", async () => {
    mockAniZip();
    const res = await embed("301/episodes/2/embed?lang=sub&autoplay=true&t=30");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      provider: "aniembed",
      anilistId: 301,
      episode: 2,
      url: "https://aniembed.se/e/301/2?lang=sub&autoplay=1&t=30&hasPrev=1&hasNext=1",
      origin: "https://aniembed.se",
      prev: 1,
      next: 3,
    });
  });

  it("has no prev for the first episode", async () => {
    mockAniZip();
    const body = await (await embed("302/episodes/1/embed")).json();
    expect(body).toMatchObject({
      prev: null,
      next: 2,
      url: "https://aniembed.se/e/302/1?hasPrev=0&hasNext=1",
    });
  });

  it("has no next when the following episode has not aired", async () => {
    mockAniZip();
    const body = await (await embed("303/episodes/3/embed")).json();
    expect(body).toMatchObject({ prev: 2, next: null });
  });

  it.each([
    ["an unaired episode", "304/episodes/4/embed"],
    ["a missing episode", "304/episodes/99/embed"],
  ])("returns 404 for %s", async (_, path) => {
    mockAniZip();
    const res = await embed(path);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it.each([
    ["episode 0", "305/episodes/0/embed"],
    ["an unknown lang", "305/episodes/1/embed?lang=raw"],
    ["a negative timestamp", "305/episodes/1/embed?t=-5"],
  ])("returns 400 for %s", async (_, path) => {
    const res = await embed(path);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "BAD_REQUEST" } });
  });
});
