import { cached, TTL } from "../core/cache.js";
import { notFound, UpstreamError } from "../core/errors.js";
import { request } from "../core/http.js";

const ENDPOINT = "https://graphql.anilist.co";
const PER_PAGE = 20;

export interface Titles {
  romaji: string | null;
  english: string | null;
  native: string | null;
}

export interface AnimeCard {
  id: number;
  title: Titles;
  cover: string | null;
  format: string | null;
  status: string | null;
  episodes: number | null;
  year: number | null;
  genres: string[];
  score: number | null;
}

export interface Relation {
  relation: string;
  id: number;
  type: "ANIME" | "MANGA";
  format: string | null;
  status: string | null;
  title: Titles;
  cover: string | null;
}

export interface AnimeInfo extends AnimeCard {
  description: string | null;
  banner: string | null;
  season: string | null;
  duration: number | null;
  synonyms: string[];
  studios: string[];
  relations: Relation[];
  /** YouTube video id. */
  trailer: string | null;
  /** Highest aired episode number, derived from nextEpisode, episodes and status. */
  latestEpisode: number | null;
  nextEpisode: { number: number; airingAt: number } | null;
}

export interface Paged<T> {
  page: number;
  hasNextPage: boolean;
  results: T[];
}

export interface AiringEpisode {
  episode: number;
  airingAt: number;
  anime: AnimeCard;
}

// Raw AniList shapes, only the fields we ask for.
interface RawCard {
  id: number;
  title: Titles;
  coverImage: { extraLarge: string | null } | null;
  format: string | null;
  status: string | null;
  episodes: number | null;
  seasonYear: number | null;
  isAdult: boolean;
  genres: string[];
  averageScore: number | null;
}

interface RawRelationNode {
  id: number;
  type: "ANIME" | "MANGA";
  format: string | null;
  status: string | null;
  isAdult: boolean;
  title: Titles;
  coverImage: { extraLarge: string | null } | null;
}

interface RawInfo extends RawCard {
  description: string | null;
  bannerImage: string | null;
  season: string | null;
  duration: number | null;
  synonyms: string[];
  studios: { nodes: { name: string }[] } | null;
  relations: { edges: { relationType: string | null; node: RawRelationNode | null }[] } | null;
  trailer: { id: string | null; site: string | null } | null;
  nextAiringEpisode: { episode: number; airingAt: number } | null;
}

interface RawAiring {
  episode: number;
  airingAt: number;
  media: RawCard;
}

interface RawPage<T> {
  Page: { pageInfo: { currentPage: number; hasNextPage: boolean } } & T;
}

const CARD = `id title { romaji english native } coverImage { extraLarge } format status episodes seasonYear isAdult genres averageScore`;
const PAGE_INFO = "pageInfo { currentPage hasNextPage }";

const SEARCH_QUERY = `query ($page: Int, $search: String, $genre: String) {
  Page(page: $page, perPage: ${PER_PAGE}) { ${PAGE_INFO}
    media(type: ANIME, isAdult: false, search: $search, genre: $genre, sort: [SEARCH_MATCH, POPULARITY_DESC]) { ${CARD} }
  }
}`;

const TRENDING_QUERY = `query ($page: Int) {
  Page(page: $page, perPage: ${PER_PAGE}) { ${PAGE_INFO}
    media(type: ANIME, isAdult: false, sort: TRENDING_DESC) { ${CARD} }
  }
}`;

const AIRING_QUERY = `query ($page: Int, $perPage: Int, $after: Int, $before: Int, $sort: [AiringSort]) {
  Page(page: $page, perPage: $perPage) { ${PAGE_INFO}
    airingSchedules(airingAt_greater: $after, airingAt_lesser: $before, sort: $sort) {
      episode airingAt media { ${CARD} }
    }
  }
}`;

const INFO_QUERY = `query ($id: Int) {
  Media(id: $id, type: ANIME) {
    ${CARD}
    description(asHtml: false) bannerImage season duration synonyms
    studios(isMain: true) { nodes { name } }
    relations { edges { relationType(version: 2) node { id type format status isAdult title { romaji english native } coverImage { extraLarge } } } }
    trailer { id site }
    nextAiringEpisode { episode airingAt }
  }
}`;

const GENRES_QUERY = "{ GenreCollection }";

async function query<T>(gql: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await request(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: gql, variables }),
  });
  const body = (await res.json()) as { data?: T };
  if (!body.data) throw new UpstreamError("AniList returned no data");
  return body.data;
}

const toCard = (m: RawCard): AnimeCard => ({
  id: m.id,
  title: m.title,
  cover: m.coverImage?.extraLarge ?? null,
  format: m.format,
  status: m.status,
  episodes: m.episodes,
  year: m.seasonYear,
  genres: m.genres ?? [],
  score: m.averageScore,
});

const toRelations = (m: RawInfo): Relation[] =>
  (m.relations?.edges ?? []).flatMap(({ relationType, node }) =>
    node && !node.isAdult
      ? [
          {
            relation: relationType ?? "OTHER",
            id: node.id,
            type: node.type,
            format: node.format,
            status: node.status,
            title: node.title,
            cover: node.coverImage?.extraLarge ?? null,
          },
        ]
      : [],
  );

const latestEpisode = (m: RawInfo): number | null => {
  if (m.nextAiringEpisode) return m.nextAiringEpisode.episode - 1;
  return m.status === "FINISHED" ? m.episodes : null;
};

const toAiring = (a: RawAiring): AiringEpisode => ({
  episode: a.episode,
  airingAt: a.airingAt,
  anime: toCard(a.media),
});

const nowSeconds = () => Math.floor(Date.now() / 1000);

async function mediaPage(gql: string, variables: Record<string, unknown>): Promise<Paged<AnimeCard>> {
  const { Page } = await query<RawPage<{ media: RawCard[] }>>(gql, variables);
  return {
    page: Page.pageInfo.currentPage,
    hasNextPage: Page.pageInfo.hasNextPage,
    results: Page.media.map(toCard),
  };
}

async function airingPage(variables: Record<string, unknown>): Promise<Paged<AiringEpisode>> {
  const { Page } = await query<RawPage<{ airingSchedules: RawAiring[] }>>(AIRING_QUERY, variables);
  return {
    page: Page.pageInfo.currentPage,
    hasNextPage: Page.pageInfo.hasNextPage,
    results: Page.airingSchedules.filter((a) => !a.media.isAdult).map(toAiring),
  };
}

export const searchAnime = (params: { q?: string; genre?: string; page: number }) =>
  cached(`anilist:search:${params.q?.toLowerCase()}:${params.genre}:${params.page}`, TTL.hour, () =>
    mediaPage(SEARCH_QUERY, { search: params.q, genre: params.genre, page: params.page }),
  );

export const getTrending = (page: number) =>
  cached(`anilist:trending:${page}`, TTL.hour, () => mediaPage(TRENDING_QUERY, { page }));

/** Episodes that already aired, newest first. */
export const getRecentEpisodes = (page: number) =>
  cached(`anilist:recent:${page}`, 5 * TTL.minute, () =>
    airingPage({ page, perPage: PER_PAGE, before: nowSeconds(), sort: ["TIME_DESC"] }),
  );

/** Every episode airing in the next `days` days, soonest first. Times are Unix seconds; group by day on the client. */
export const getSchedule = (days: number) =>
  cached(`anilist:schedule:${days}`, 15 * TTL.minute, async () => {
    const after = nowSeconds();
    const before = after + days * TTL.day;
    const episodes: AiringEpisode[] = [];
    // AniList returns at most 50 per page; 10 pages covers two weeks of airings.
    for (let page = 1; page <= 10; page++) {
      const result = await airingPage({ page, perPage: 50, after, before, sort: ["TIME"] });
      episodes.push(...result.results);
      if (!result.hasNextPage) break;
    }
    return episodes;
  });

export const getGenres = () =>
  cached("anilist:genres", TTL.day, async () => {
    const { GenreCollection } = await query<{ GenreCollection: string[] }>(GENRES_QUERY);
    return GenreCollection.filter((g) => g !== "Hentai");
  });

export const getAnime = (id: number) =>
  cached(`anilist:info:${id}`, TTL.hour, async (): Promise<AnimeInfo> => {
    try {
      const { Media: m } = await query<{ Media: RawInfo }>(INFO_QUERY, { id });
      return {
        ...toCard(m),
        description: m.description,
        banner: m.bannerImage,
        season: m.season,
        duration: m.duration,
        synonyms: m.synonyms,
        studios: m.studios?.nodes.map((s) => s.name) ?? [],
        relations: toRelations(m),
        trailer: m.trailer?.site?.toLowerCase() === "youtube" ? m.trailer.id : null,
        latestEpisode: latestEpisode(m),
        nextEpisode: m.nextAiringEpisode && {
          number: m.nextAiringEpisode.episode,
          airingAt: m.nextAiringEpisode.airingAt,
        },
      };
    } catch (err) {
      if (err instanceof UpstreamError && err.upstreamStatus === 404) throw notFound(`Anime ${id} not found`);
      throw err;
    }
  });
