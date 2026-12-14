import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGINS: z.string().default("*"),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(60),
  /** Set to true only behind a reverse proxy (Nginx, Cloudflare…) that sets X-Forwarded-For. */
  TRUST_PROXY: z.stringbool().default(false),
  ANIEMBED_BASE_URL: z.url().default("https://aniembed.se"),
});

const env = schema.parse(process.env);

export const config = {
  port: env.PORT,
  corsOrigins: env.CORS_ORIGINS === "*" ? "*" : env.CORS_ORIGINS.split(",").map((o) => o.trim()),
  rateLimitPerMinute: env.RATE_LIMIT_PER_MINUTE,
  trustProxy: env.TRUST_PROXY,
  aniembedBaseUrl: env.ANIEMBED_BASE_URL.replace(/\/+$/, ""),
};
