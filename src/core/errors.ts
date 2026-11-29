import type { ErrorHandler } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export class AppError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** A site we depend on failed, or returned something we couldn't parse. */
export class UpstreamError extends AppError {
  constructor(
    message: string,
    readonly upstreamStatus: number | null = null,
  ) {
    super(502, "UPSTREAM_ERROR", message);
  }
}

export const notFound = (message: string) => new AppError(404, "NOT_FOUND", message);

export const errorBody = (code: string, message: string) => ({ error: { code, message } });

export const onError: ErrorHandler = (err, c) => {
  if (err instanceof AppError) return c.json(errorBody(err.code, err.message), err.status);
  console.error(err);
  return c.json(errorBody("INTERNAL_ERROR", "Something went wrong"), 500);
};
