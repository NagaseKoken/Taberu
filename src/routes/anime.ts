import { Hono } from "hono";
import { z } from "zod";
import { validate } from "../core/validate.js";
import { getEmbed } from "../meta/aniembed.js";
import {
  getAnime,
  getGenres,
  getRecentEpisodes,
  getSchedule,
  getTrending,
  searchAnime,
} from "../meta/anilist.js";
import { getEpisodes } from "../meta/episodes.js";

const page = z.coerce.number().int().min(1).max(50).default(1);

const searchQuery = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
    genre: z.string().trim().min(1).max(50).optional(),
    page,
  })
  .refine((v) => v.q || v.genre, { message: "Provide q or genre", path: ["q"] });

const pageQuery = z.object({ page });
const scheduleQuery = z.object({ days: z.coerce.number().int().min(1).max(14).default(7) });
const idParam = z.object({ id: z.coerce.number().int().positive() });
const episodeParam = idParam.extend({ episode: z.coerce.number().int().positive() });
const embedQuery = z.object({
  lang: z.enum(["sub", "dub"]).optional(),
  autoplay: z.stringbool().optional(),
  t: z.coerce.number().int().min(0).optional(),
});

export const animeRoutes = new Hono()
  .get("/search", validate("query", searchQuery), async (c) =>
    c.json(await searchAnime(c.req.valid("query"))),
  )
  .get("/trending", validate("query", pageQuery), async (c) =>
    c.json(await getTrending(c.req.valid("query").page)),
  )
  .get("/recent", validate("query", pageQuery), async (c) =>
    c.json(await getRecentEpisodes(c.req.valid("query").page)),
  )
  .get("/schedule", validate("query", scheduleQuery), async (c) =>
    c.json(await getSchedule(c.req.valid("query").days)),
  )
  .get("/genres", async (c) => c.json(await getGenres()))
  .get("/:id", validate("param", idParam), async (c) => c.json(await getAnime(c.req.valid("param").id)))
  .get("/:id/episodes", validate("param", idParam), async (c) =>
    c.json(await getEpisodes(c.req.valid("param").id)),
  )
  .get(
    "/:id/episodes/:episode/embed",
    validate("param", episodeParam),
    validate("query", embedQuery),
    async (c) => {
      const { id, episode } = c.req.valid("param");
      return c.json(await getEmbed(id, episode, c.req.valid("query")));
    },
  );
