import { Hono } from "hono";
import { cors } from "hono/cors";
import { config } from "./config.js";
import { errorBody, onError } from "./core/errors.js";
import { rateLimit } from "./core/rate-limit.js";
import { animeRoutes } from "./routes/anime.js";

const app = new Hono();

app.use(cors({ origin: config.corsOrigins }));
app.use(
  "/anime/*",
  rateLimit({ limit: config.rateLimitPerMinute, windowMs: 60_000, trustProxy: config.trustProxy }),
);

app.get("/health", (c) => c.json({ ok: true }));
app.route("/anime", animeRoutes);

app.notFound((c) => c.json(errorBody("NOT_FOUND", "Route not found"), 404));
app.onError(onError);

export default app;
