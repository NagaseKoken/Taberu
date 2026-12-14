import { cached, TTL } from "../core/cache.js";
import { UpstreamError } from "../core/errors.js";
import { getJson } from "../core/http.js";
import { type AnimeInfo, getAnime } from "./anilist.js";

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

/** TVDB writes some apostrophes as backticks ("Fire Rat`s Cloak"). */
const fixApostrophes = (text: string | null | undefined) => text?.replaceAll("`", "’") ?? null;

/** Regular episodes only: ani.zip keys specials as "S1", "S2"…, which we skip. */
export function toEpisodes(data: AniZipResponse, now = Date.now()): Episode[] {
  return Object.entries(data.episodes ?? {})
    .filter(([key]) => /^\d+$/.test(key))
    .map(([key, ep]) => ({
      number: Number(key),
      title: fixApostrophes(ep.title?.en),
      titleRomaji: fixApostrophes(ep.title?.["x-jat"]),
      summary: fixApostrophes(ep.overview),
      image: ep.image ?? null,
      airDate: ep.airDateUtc ?? null,
      runtime: ep.runtime ?? null,
      aired: ep.airDateUtc ? Date.parse(ep.airDateUtc) <= now : true,
    }))
    .sort((a, b) => a.number - b.number);
}

const placeholder = (number: number, anime: AnimeInfo): Episode => ({
  number,
  title: null,
  titleRomaji: null,
  summary: null,
  image: null,
  airDate: null,
  runtime: anime.duration,
  aired: anime.status !== "NOT_YET_RELEASED",
});

/** When ani.zip doesn't know the anime, list numbered episodes from AniList's aired count. */
function episodesFromAniList(anime: AnimeInfo): Episode[] {
  if (anime.status === "NOT_YET_RELEASED") return [];
  const aired = anime.nextEpisode ? anime.nextEpisode.number - 1 : (anime.episodes ?? 0);
  return Array.from({ length: aired }, (_, i) => placeholder(i + 1, anime));
}

/** ani.zip lists a movie as "Complete Movie" plus "Part x of y" rows; we return it as one episode. */
function movieEpisode(anime: AnimeInfo, episodes: Episode[]): Episode[] {
  const [first] = episodes;
  return [first ? { ...first, number: 1, runtime: anime.duration } : placeholder(1, anime)];
}

export const getEpisodes = (id: number) =>
  cached(`episodes:${id}`, TTL.hour, async () => {
    // Both are needed, so fetch them together; getAnime is usually already cached.
    const [anime, aniZip] = await Promise.all([
      getAnime(id),
      getJson<AniZipResponse>(`https://api.ani.zip/mappings?anilist_id=${id}`).catch((err) => {
        if (err instanceof UpstreamError) return null;
        throw err;
      }),
    ]);
    const episodes = aniZip ? toEpisodes(aniZip) : [];
    if (anime.format === "MOVIE") return movieEpisode(anime, episodes);
    return episodes.length > 0 ? episodes : episodesFromAniList(anime);
  });
