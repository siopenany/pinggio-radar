/** Public data shapes returned by the hosted, read-only Pinggio workspace API. */
export interface Radar {
  id: string;
  name: string;
  goal?: string;
  query?: string;
  version?: number;
  sources: Array<{ platform: string; enabled?: boolean }>;
}

export interface Match {
  key: string;
  monitor: string;
  platform: string;
  title?: string;
  body?: string;
  url?: string;
  decision?: string;
  reason?: string;
  score?: number;
  previewOnly?: boolean;
  evidence?: string;
}

export interface Run {
  id: string;
  monitor?: string;
  platform: string;
  status: "complete" | "failed" | "paused";
  at?: number;
  ids?: string[];
  cost: number;
  fresh?: number;
}

export interface Usage {
  available: number;
  held: number;
  dailyCap?: number;
  monthlyCap?: number;
  creditsPerDollar: number;
  signupCredits?: number;
  ledger: Array<{
    at: number;
    item: string;
    amount: number;
    reference?: string;
  }>;
}

export interface Insights {
  total: number;
  themes: unknown[];
  migrations: unknown[];
  painPoints: unknown[];
  platforms?: unknown[];
  contacted?: number;
  won?: number;
}

export interface MatchFilter {
  monitor?: string;
  platform?: string;
}

export interface ClientOptions {
  /** Timeout for one GET, including reading its body. Defaults to 30 seconds. */
  timeoutMs?: number;
}

export class PinggioError extends Error {
  override name = "PinggioError";
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAfter?: string,
  ) {
    super(message);
  }
}

function field(value: string, name: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(name + " must be a nonempty string");
  }
  return value;
}

function segment(value: string): string {
  // Dots alone are path navigation even when percent-encoded.
  if (value === "." || value === "..")
    throw new TypeError("Invalid identifier");
  return encodeURIComponent(field(value, "Identifier"));
}

function query(filters: MatchFilter): string {
  const params = new URLSearchParams();
  if (filters.monitor !== undefined)
    params.set("monitor", field(filters.monitor, "monitor"));
  if (filters.platform !== undefined)
    params.set("platform", field(filters.platform, "platform"));
  return params.size ? "?" + params.toString() : "";
}

/** No writes, automatic retries, redirect following or custom destinations. */
export class Pinggio {
  readonly #key: string;
  readonly #timeout: number;

  constructor(workspaceKey: string, options: ClientOptions = {}) {
    if (
      typeof workspaceKey !== "string" ||
      !/^[\x21-\x7e]+$/.test(workspaceKey)
    ) {
      throw new TypeError("Provide a Pinggio workspace key without whitespace");
    }
    this.#timeout = options.timeoutMs ?? 30_000;
    if (
      !Number.isInteger(this.#timeout) ||
      this.#timeout < 1 ||
      this.#timeout > 2_147_483_647
    ) {
      throw new RangeError("timeoutMs must be a positive 32-bit integer");
    }
    this.#key = workspaceKey;
  }

  static fromEnv(options: ClientOptions = {}): Pinggio {
    const key = process.env.PINGGIO_WORKSPACE_KEY;
    if (!key)
      throw new TypeError(
        "Set PINGGIO_WORKSPACE_KEY before reading a workspace",
      );
    return new Pinggio(key, options);
  }

  listMonitors(): Promise<Radar[]> {
    return this.#get("monitors", true);
  }

  listMatches(filters: MatchFilter = {}): Promise<Match[]> {
    return this.#get("matches" + query(filters), true);
  }

  getMatch(key: string): Promise<Match> {
    return this.#get("matches/" + segment(key));
  }

  getInsights(): Promise<Insights> {
    return this.#get("insights");
  }

  listRuns(): Promise<Run[]> {
    return this.#get("runs", true);
  }

  getRun(id: string): Promise<Run> {
    return this.#get("runs/" + segment(id));
  }

  getUsage(): Promise<Usage> {
    return this.#get("usage");
  }

  async #get<T>(path: string, many = false): Promise<T> {
    const signal = AbortSignal.timeout(this.#timeout);
    let response: Response;
    try {
      response = await fetch("https://pinggio.com/v1/" + path, {
        method: "GET",
        redirect: "error",
        credentials: "omit",
        headers: {
          "Cache-Control": "no-store",
          Accept: "application/json",
          Authorization: "Bearer " + this.#key,
        },
        signal,
      });
    } catch {
      throw new PinggioError(
        signal.aborted
          ? "Pinggio request timed out"
          : "Pinggio connection failed",
      );
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new PinggioError(
        "Pinggio returned HTTP " + response.status,
        response.status,
        response.headers.get("retry-after") ?? undefined,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new PinggioError(
        signal.aborted ? "Pinggio request timed out" : "Invalid Pinggio JSON",
        response.status,
      );
    }
    // Leave optional fields, new fields, and a score of zero intact.
    if (
      !payload ||
      typeof payload !== "object" ||
      !("data" in payload) ||
      !payload.data ||
      typeof payload.data !== "object" ||
      Array.isArray(payload.data) !== many
    ) {
      throw new PinggioError("Unexpected Pinggio response", response.status);
    }
    return payload.data as T;
  }
}
