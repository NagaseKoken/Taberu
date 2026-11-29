import { cached, TTL } from "../core/cache.js";
import { UpstreamError } from "../core/errors.js";
import { getJson } from "../core/http.js";
import { getAnime } from "./anilist.js";

export interface Episode {
  number: number;
  title: string | null;
  titleRomaji: string | null;
  summary: string | null;
  image: string | null;
  airDate: string | null;
  runtime: number | null;
  aired: boolean;
}

/** Shape of https://api.ani.zip/mappings, only the fields we read. */
export interface AniZipResponse {
  episodes?: Record<
    string,
    {
      title?: { en?: string; "x-jat"?: string } | null;
      overview?: string | null;
      image?: string | null;
      airDateUtc?: string | null;
      runtime?: number | null;
    }
  >;
}

/** Regular episodes only: ani.zip keys specials as "S1", "S2"…, which we skip. */
export function toEpisodes(data: AniZipResponse, now = Date.now()): Episode[] {
  return Object.entries(data.episodes ?? {})
    .filter(([key]) => /^\d+$/.test(key))
    .map(([key, ep]) => ({
      number: Number(key),
      title: ep.title?.en ?? null,
      titleRomaji: ep.title?.["x-jat"] ?? null,
      summary: ep.overview ?? null,
      image: ep.image ?? null,
      airDate: ep.airDateUtc ?? null,
      runtime: ep.runtime ?? null,
      aired: ep.airDateUtc ? Date.parse(ep.airDateUtc) <= now : true,
    }))
    .sort((a, b) => a.number - b.number);
}

/** When ani.zip doesn't know the anime, list numbered episodes from AniList's aired count. */
async function episodesFromAniList(id: number): Promise<Episode[]> {
  const anime = await getAnime(id);
  const aired = anime.nextEpisode ? anime.nextEpisode.number - 1 : (anime.episodes ?? 0);
  return Array.from({ length: aired }, (_, i) => ({
    number: i + 1,
    title: null,
    titleRomaji: null,
    summary: null,
    image: null,
    airDate: null,
    runtime: anime.duration,
    aired: true,
  }));
}

export const getEpisodes = (id: number) =>
  cached(`episodes:${id}`, TTL.hour, async () => {
    try {
      const episodes = toEpisodes(
        await getJson<AniZipResponse>(`https://api.ani.zip/mappings?anilist_id=${id}`),
      );
      if (episodes.length > 0) return episodes;
    } catch (err) {
      if (!(err instanceof UpstreamError)) throw err;
    }
    return episodesFromAniList(id);
  });
