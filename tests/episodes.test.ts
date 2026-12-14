import { describe, expect, it } from "vitest";
import { toEpisodes } from "../src/meta/episodes.js";

describe("toEpisodes", () => {
  const now = Date.parse("2026-01-10T00:00:00Z");

  it("keeps regular episodes in order and skips specials", () => {
    const episodes = toEpisodes(
      {
        episodes: {
          "2": { title: { en: "Second" }, airDateUtc: "2026-01-08T00:00:00Z" },
          S1: { title: { en: "Special" } },
          "1": { title: { en: "First", "x-jat": "Ichi" }, airDateUtc: "2026-01-01T00:00:00Z", runtime: 24 },
        },
      },
      now,
    );
    expect(episodes.map((e) => e.number)).toEqual([1, 2]);
    expect(episodes[0]).toMatchObject({ title: "First", titleRomaji: "Ichi", runtime: 24, aired: true });
  });

  it("marks future episodes as not aired", () => {
    const [ep] = toEpisodes({ episodes: { "1": { airDateUtc: "2026-02-01T00:00:00Z" } } }, now);
    expect(ep?.aired).toBe(false);
  });

  it("turns backticks used as apostrophes into ’", () => {
    const [ep] = toEpisodes(
      {
        episodes: {
          "1": { title: { en: "Fire Rat`s Cloak", "x-jat": "Hinezumi`s" }, overview: "Kaguya`s test" },
        },
      },
      now,
    );
    expect(ep).toMatchObject({
      title: "Fire Rat’s Cloak",
      titleRomaji: "Hinezumi’s",
      summary: "Kaguya’s test",
    });
  });

  it("handles a response without episodes", () => {
    expect(toEpisodes({}, now)).toEqual([]);
  });
});
