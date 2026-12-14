import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../src/app.js";

const card = (id: number) => ({
  id,
  title: { romaji: `Romaji ${id}`, english: `English ${id}`, native: null },
  coverImage: { extraLarge: `https://img/${id}.jpg` },
  format: "TV",
  status: "FINISHED",
  episodes: 12,
  seasonYear: 2024,
  isAdult: false,
  genres: ["Action", "Drama"],
  averageScore: 81,
});

/** A full AniList Media for /anime/:id, with overrides. */
const media = (id: number, extra: Record<string, unknown> = {}) => ({
  ...card(id),
  description: null,
  bannerImage: null,
  season: null,
  duration: 24,
  synonyms: [],
  studios: { nodes: [] },
  relations: { edges: [] },
  trailer: null,
  nextAiringEpisode: null,
  ...extra,
});

/** Answers AniList and ani.zip requests from a handler, so tests never touch the network. */
function mockFetch(
  handler: (url: string, body: { query?: string; variables?: Record<string, unknown> }) => Response,
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) =>
      handler(url, init?.body ? JSON.parse(String(init.body)) : {}),
    ),
  );
}

const json = (data: unknown, status = 200) => Response.json(data, { status });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /anime/search", () => {
  it("maps AniList results to anime cards", async () => {
    mockFetch(() =>
      json({ data: { Page: { pageInfo: { currentPage: 1, hasNextPage: true }, media: [card(1)] } } }),
    );
    const res = await app.request("/anime/search?q=unique-search-term");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      page: 1,
      hasNextPage: true,
      results: [
        {
          id: 1,
          title: { romaji: "Romaji 1", english: "English 1", native: null },
          cover: "https://img/1.jpg",
          format: "TV",
          status: "FINISHED",
          episodes: 12,
          year: 2024,
          genres: ["Action", "Drama"],
          score: 81,
        },
      ],
    });
  });

  it("rejects a request with neither q nor genre", async () => {
    const res = await app.request("/anime/search");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "BAD_REQUEST" } });
  });
});

describe("GET /anime/:id", () => {
  it("maps studios, relations, trailer and latestEpisode", async () => {
    const node = (id: number, isAdult: boolean) => ({
      id,
      type: "MANGA",
      format: "MANGA",
      status: "FINISHED",
      isAdult,
      title: { romaji: `Source ${id}`, english: null, native: null },
      coverImage: { extraLarge: null },
    });
    mockFetch(() =>
      json({
        data: {
          Media: media(120, {
            status: "RELEASING",
            studios: { nodes: [{ name: "Madhouse" }] },
            relations: {
              edges: [
                { relationType: "SOURCE", node: node(900, false) },
                { relationType: "SIDE_STORY", node: node(901, true) },
              ],
            },
            trailer: { id: "abc123", site: "youtube" },
            nextAiringEpisode: { episode: 8, airingAt: 0 },
          }),
        },
      }),
    );
    const body = await (await app.request("/anime/120")).json();
    expect(body).toMatchObject({
      studios: ["Madhouse"],
      relations: [
        {
          relation: "SOURCE",
          id: 900,
          type: "MANGA",
          format: "MANGA",
          status: "FINISHED",
          title: { romaji: "Source 900", english: null, native: null },
          cover: null,
        },
      ],
      trailer: "abc123",
      latestEpisode: 7,
      genres: ["Action", "Drama"],
      score: 81,
    });
    expect(body.relations).toHaveLength(1);
  });

  it("uses the episode count as latestEpisode once finished, and ignores non-YouTube trailers", async () => {
    mockFetch(() => json({ data: { Media: media(121, { trailer: { id: "x", site: "dailymotion" } }) } }));
    expect(await (await app.request("/anime/121")).json()).toMatchObject({
      latestEpisode: 12,
      trailer: null,
    });
  });

  it("has no latestEpisode before release", async () => {
    mockFetch(() => json({ data: { Media: media(122, { status: "NOT_YET_RELEASED" }) } }));
    expect(await (await app.request("/anime/122")).json()).toMatchObject({ latestEpisode: null });
  });

  it("answers HEAD with 200 for a known id and 404 for an unknown one, without a body", async () => {
    mockFetch(() => json({ data: { Media: media(123) } }));
    const ok = await app.request("/anime/123", { method: "HEAD" });
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("");

    mockFetch(() => json({ errors: [{ message: "Not Found." }], data: { Media: null } }, 404));
    const missing = await app.request("/anime/124", { method: "HEAD" });
    expect(missing.status).toBe(404);
    expect(await missing.text()).toBe("");
  });

  it("turns AniList's 404 into our 404", async () => {
    mockFetch(() => json({ errors: [{ message: "Not Found." }], data: { Media: null } }, 404));
    const res = await app.request("/anime/111");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "NOT_FOUND", message: "Anime 111 not found" } });
  });

  it("reports a broken upstream as 502", async () => {
    mockFetch(() => json({}, 503));
    const res = await app.request("/anime/112");
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: { code: "UPSTREAM_ERROR" } });
  });
});

describe("GET /anime/:id/episodes", () => {
  it("uses ani.zip episode metadata", async () => {
    mockFetch((url) =>
      url.includes("ani.zip")
        ? json({ episodes: { "1": { title: { en: "Pilot" }, airDateUtc: "2020-01-01T00:00:00Z" } } })
        : json({ data: { Media: media(201) } }),
    );
    const res = await app.request("/anime/201/episodes");
    expect(await res.json()).toMatchObject([{ number: 1, title: "Pilot", aired: true }]);
  });

  it("falls back to AniList's aired count when ani.zip doesn't know the anime", async () => {
    mockFetch((url) =>
      url.includes("ani.zip")
        ? json({}, 404)
        : json({
            data: {
              Media: media(202, { status: "RELEASING", nextAiringEpisode: { episode: 4, airingAt: 0 } }),
            },
          }),
    );
    const res = await app.request("/anime/202/episodes");
    const episodes = (await res.json()) as { number: number }[];
    expect(episodes.map((e) => e.number)).toEqual([1, 2, 3]);
  });

  it("returns nothing for an unreleased anime ani.zip doesn't know", async () => {
    mockFetch((url) =>
      url.includes("ani.zip")
        ? json({}, 404)
        : json({ data: { Media: media(203, { status: "NOT_YET_RELEASED", episodes: 52 }) } }),
    );
    expect(await (await app.request("/anime/203/episodes")).json()).toEqual([]);
  });

  it("returns a movie as one episode, using ani.zip's first entry", async () => {
    mockFetch((url) =>
      url.includes("ani.zip")
        ? json({
            episodes: {
              "1": { title: { en: "Complete Movie" }, airDateUtc: "2001-07-20T00:00:00Z", runtime: 60 },
              "2": { title: { en: "Part 2 of 2" }, airDateUtc: "2001-07-20T00:00:00Z", runtime: 60 },
            },
          })
        : json({ data: { Media: media(204, { format: "MOVIE", episodes: 1, duration: 125 }) } }),
    );
    expect(await (await app.request("/anime/204/episodes")).json()).toEqual([
      expect.objectContaining({ number: 1, title: "Complete Movie", runtime: 125, aired: true }),
    ]);
  });

  it("returns a placeholder episode for a movie ani.zip doesn't know", async () => {
    mockFetch((url) =>
      url.includes("ani.zip")
        ? json({}, 404)
        : json({ data: { Media: media(205, { format: "MOVIE", episodes: 1, duration: 90 }) } }),
    );
    expect(await (await app.request("/anime/205/episodes")).json()).toEqual([
      expect.objectContaining({ number: 1, title: null, runtime: 90, aired: true }),
    ]);
  });
});
