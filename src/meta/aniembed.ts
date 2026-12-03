import { config } from "../config.js";
import { notFound } from "../core/errors.js";
import { getEpisodes } from "./episodes.js";

export interface EmbedOptions {
  lang?: "sub" | "dub";
  autoplay?: boolean;
  /** Start position in seconds. */
  t?: number;
}

export interface EpisodeEmbed {
  provider: "aniembed";
  anilistId: number;
  episode: number;
  /** iframe src for the AniEmbed player. */
  url: string;
  /** Origin the player posts messages from; check `event.origin` against it. */
  origin: string;
  prev: number | null;
  next: number | null;
}

const flag = (value: boolean) => (value ? "1" : "0");

export function buildEmbedUrl(
  id: number,
  episode: number,
  opts: EmbedOptions & { hasPrev: boolean; hasNext: boolean },
): string {
  const params = new URLSearchParams();
  if (opts.lang) params.set("lang", opts.lang);
  if (opts.autoplay !== undefined) params.set("autoplay", flag(opts.autoplay));
  if (opts.t !== undefined) params.set("t", String(opts.t));
  params.set("hasPrev", flag(opts.hasPrev));
  params.set("hasNext", flag(opts.hasNext));
  return `${config.aniembedBaseUrl}/e/${id}/${episode}?${params}`;
}

/** Embed info for an aired episode; prev/next point at neighbouring aired episodes. */
export async function getEmbed(id: number, episode: number, opts: EmbedOptions = {}): Promise<EpisodeEmbed> {
  const aired = (await getEpisodes(id)).filter((ep) => ep.aired);
  const index = aired.findIndex((ep) => ep.number === episode);
  if (index === -1) throw notFound(`Episode ${episode} of anime ${id} is not available`);

  const prev = aired[index - 1]?.number ?? null;
  const next = aired[index + 1]?.number ?? null;
  return {
    provider: "aniembed",
    anilistId: id,
    episode,
    url: buildEmbedUrl(id, episode, { ...opts, hasPrev: prev !== null, hasNext: next !== null }),
    origin: new URL(config.aniembedBaseUrl).origin,
    prev,
    next,
  };
}
