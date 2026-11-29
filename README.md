# Taberu

A small, typed anime metadata API. Every anime is identified by its **AniList ID**. Data comes from [AniList](https://anilist.co) (search, info, lists, schedule) and [ani.zip](https://api.ani.zip) (per-episode titles, thumbnails and air dates).

## Run

```sh
pnpm install
cp .env.example .env   # optional, defaults work locally
pnpm dev               # http://localhost:3000
```

Production: `pnpm build && pnpm start`, or `docker build -t taberu . && docker run -p 3000:3000 taberu`.

## API

| Route | Returns |
|---|---|
| `GET /health` | `{ ok: true }` |
| `GET /anime/search?q=&genre=&page=` | Paged anime cards. Needs `q`, `genre`, or both |
| `GET /anime/trending?page=` | Paged trending anime |
| `GET /anime/recent?page=` | Paged episodes that already aired, newest first |
| `GET /anime/schedule?days=` | Episodes airing in the next 1–14 days (default 7), soonest first |
| `GET /anime/genres` | Genre names, for `search?genre=` |
| `GET /anime/:id` | Full anime info |
| `GET /anime/:id/episodes` | Episode list with titles, thumbnails, air dates and `aired` |

- Paged responses look like `{ page, hasNextPage, results }`.
- Times (`airingAt`) are Unix seconds. Group them by day on the client, in the viewer's timezone.
- Every error looks like `{ error: { code, message } }`. The codes are `BAD_REQUEST` (400), `NOT_FOUND` (404), `RATE_LIMITED` (429), `UPSTREAM_ERROR` (502) and `INTERNAL_ERROR` (500).

## Config

| Variable | Default | |
|---|---|---|
| `PORT` | `3000` | |
| `CORS_ORIGINS` | `*` | Comma-separated allowed origins |
| `RATE_LIMIT_PER_MINUTE` | `60` | Per IP, on `/anime/*` |
| `TRUST_PROXY` | `false` | Set `true` only behind a reverse proxy, so the client IP is read from `X-Forwarded-For` |

## Project layout

```
src/
  index.ts          start the Node server
  app.ts            middleware + routes
  config.ts         env, validated with Zod
  core/             http (the only fetch wrapper), cache, errors, validation, rate limit
  meta/             anilist.ts, episodes.ts (ani.zip)
  routes/anime.ts   HTTP layer only: validate input, call meta, return JSON
tests/              offline tests (fetch is mocked) + tests/live (real APIs)
```

Responses are cached in memory, and identical requests that arrive at the same time share a single upstream call. To move the cache to Redis, implement the `Cache` interface in `src/core/cache.ts` and pass it to `setCache`.

## Scripts

| Script | |
|---|---|
| `pnpm dev` | Watch mode |
| `pnpm test` | Offline tests |
| `pnpm test:live` | Tests against the real AniList and ani.zip |
| `pnpm check` | Biome lint/format + type check |
| `pnpm build` / `pnpm start` | Compile to `dist/` and run it |
