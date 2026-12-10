export type ApiResponse = { status: number; body: unknown; elapsedMs: number };

export type RetryPolicy = { maxRetries: number; onRetry: (reason: string, waitMs: number) => void };

const RETRYABLE = new Set([429, 503]);
const MAX_WAIT_MS = 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function retryDelay(response: Response | null, attempt: number): number {
  const header = Number(response?.headers.get("retry-after"));
  const backoff = Number.isFinite(header) && header > 0 ? header * 1000 : 2000 * 2 ** attempt;
  return Math.min(backoff, MAX_WAIT_MS);
}

export class ApiClient {
  private readonly cookies = new Map<string, string>();

  constructor(
    private readonly baseUrl: string,
    private readonly retry: RetryPolicy,
  ) {}

  async request(method: string, path: string, payload?: unknown): Promise<ApiResponse> {
    for (let attempt = 0; ; attempt++) {
      const started = performance.now();
      const outOfRetries = attempt >= this.retry.maxRetries;
      let response: Response | null;
      try {
        response = await this.send(method, path, payload);
      } catch (error) {
        if (outOfRetries) throw error;
        response = null;
      }
      if (response && (!RETRYABLE.has(response.status) || outOfRetries)) {
        const body = await readBody(response);
        return { status: response.status, body, elapsedMs: performance.now() - started };
      }
      const waitMs = retryDelay(response, attempt);
      await response?.body?.cancel();
      this.retry.onRetry(response ? `HTTP ${response.status}` : "network error", waitMs);
      await sleep(waitMs);
    }
  }

  private async send(method: string, path: string, body: unknown): Promise<Response> {
    const headers: Record<string, string> = {};
    if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    let payload: BodyInit | undefined;
    if (body instanceof FormData) {
      payload = body;
    } else if (body !== undefined) {
      headers["content-type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const response = await fetch(`${this.baseUrl}/api${path}`, { method, headers, body: payload });
    this.storeCookies(response.headers.getSetCookie());
    return response;
  }

  private storeCookies(setCookies: string[]) {
    for (const header of setCookies) {
      const pair = header.split(";", 1)[0] ?? "";
      const eq = pair.indexOf("=");
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = /max-age=0/i.test(header) || value === "";
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
}

async function readBody(response: Response): Promise<unknown> {
  const type = response.headers.get("content-type") ?? "";
  if (type.includes("application/json")) return response.json().catch(() => null);
  await response.arrayBuffer();
  return null;
}
