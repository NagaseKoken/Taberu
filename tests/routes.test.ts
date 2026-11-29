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
    mockFetch(() =>
      json({ episodes: { "1": { title: { en: "Pilot" }, airDateUtc: "2020-01-01T00:00:00Z" } } }),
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
              Media: {
                ...card(202),
                description: null,
                bannerImage: null,
                genres: [],
                season: null,
                averageScore: null,
                duration: 24,
                synonyms: [],
                nextAiringEpisode: { episode: 4, airingAt: 0 },
              },
            },
          }),
    );
    const res = await app.request("/anime/202/episodes");
    const episodes = (await res.json()) as { number: number }[];
    expect(episodes.map((e) => e.number)).toEqual([1, 2, 3]);
  });
});
