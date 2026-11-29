import { UpstreamError } from "./errors.js";

export const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export type RequestOptions = Omit<RequestInit, "headers" | "signal"> & {
  headers?: Record<string, string>;
  timeoutMs?: number;
  /** Extra attempts after a network error or 5xx response. */
  retries?: number;
};

/** The single place every outgoing request goes through. Throws an UPSTREAM_ERROR unless the response is 2xx. */
export async function request(url: string, options: RequestOptions = {}): Promise<Response> {
  const { headers, timeoutMs = 10_000, retries = 1, ...init } = options;
  const host = new URL(url).host;

  for (let attempt = 0; ; attempt++) {
    const isLastAttempt = attempt >= retries;
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: { "User-Agent": USER_AGENT, ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      if (isLastAttempt) throw new UpstreamError(`${host} is unreachable`);
      continue;
    }
    if (res.ok) return res;
    await res.body?.cancel();
    if (res.status < 500 || isLastAttempt) {
      throw new UpstreamError(`${host} responded with ${res.status}`, res.status);
    }
  }
}

export const getText = async (url: string, options?: RequestOptions) => (await request(url, options)).text();

export const getJson = async <T>(url: string, options?: RequestOptions) =>
  (await request(url, options)).json() as Promise<T>;
