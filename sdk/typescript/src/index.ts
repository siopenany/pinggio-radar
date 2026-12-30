/** Public data shapes returned by the hosted Pinggio workspace API. */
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

export interface Balance {
  available: number;
  held: number;
  prices: { analyze_post: number; draft_reply: number };
}

export interface ScanQuote {
  monitor_id: string;
  platform: string;
  version: number;
  fund: "free" | "paid" | "local";
  max_credits: number | null;
}

export interface ActionId {
  /** Persist one UUID for the operation before sending. Never generate it in a retry loop. */
  idempotency_key: string;
}

export interface NewRadar extends ActionId {
  name: string;
  query: string;
  platforms: string[];
  goal?: "Find buyers" | "Product support" | "Competitors" | "Pain points";
  exclude?: string;
  language?: "Any" | "English" | "中文";
}

export interface ScanRequest extends ActionId, ScanQuote {
  confirm: true;
}

export interface PostRequest extends ActionId {
  id: string;
  max_credits: number;
  confirm: true;
}

export interface DraftRequest extends PostRequest {
  tone?: "Friendly" | "Helpful" | "Concise" | "Technical";
  length?: "Short" | "Medium" | "Long";
}

export interface Operation {
  operation_id: string;
  action: "create_radar" | "run_scan" | "analyze_post" | "draft_reply";
  status: "pending" | "complete" | "failed" | "review" | "expired";
  credits?: number;
  monitor_id?: string;
  run_id?: string;
  post_key?: string;
  draft?: string;
  reused?: boolean;
  match?: Match;
}

export interface ClientOptions {
  /** Requires a workspace key with Radar actions. Disabled by default. */
  allowActions?: boolean;
  /** Timeout for one request, including reading its body. Defaults to 30 seconds. */
  timeoutMs?: number;
}

export class PinggioError extends Error {
  override name = "PinggioError";
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAfter?: string,
    readonly operationId?: string,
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

function uuid(value: string): string {
  if (
    typeof value !== "string" ||
    !/^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(
      value,
    )
  ) {
    throw new TypeError("A saved UUID is required");
  }
  return value.toLowerCase();
}

/** Read-only by default. One request per method, no retries or redirects. */
export class Pinggio {
  readonly #key: string;
  readonly #timeout: number;
  readonly #allowActions: boolean;

  constructor(workspaceKey: string, options: ClientOptions = {}) {
    if (
      typeof workspaceKey !== "string" ||
      !/^[\x21-\x7e]+$/.test(workspaceKey)
    ) {
      throw new TypeError("Provide a Pinggio workspace key without whitespace");
    }
    if (
      options.allowActions !== undefined &&
      typeof options.allowActions !== "boolean"
    )
      throw new TypeError("allowActions must be a boolean");
    this.#allowActions =
      Object.hasOwn(options, "allowActions") && options.allowActions === true;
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
    return this.#request("monitors", true);
  }

  listMatches(filters: MatchFilter = {}): Promise<Match[]> {
    return this.#request("matches" + query(filters), true);
  }

  getMatch(key: string): Promise<Match> {
    return this.#request("matches/" + segment(key));
  }

  getInsights(): Promise<Insights> {
    return this.#request("insights");
  }

  listRuns(): Promise<Run[]> {
    return this.#request("runs", true);
  }

  getRun(id: string): Promise<Run> {
    return this.#request("runs/" + segment(id));
  }

  getUsage(): Promise<Usage> {
    return this.#request("usage");
  }

  getBalance(): Promise<Balance> {
    return this.#request("balance");
  }

  estimateScan(monitorId: string, platform: string): Promise<ScanQuote> {
    return this.#request(
      "quotes?" +
        new URLSearchParams({
          monitor_id: uuid(monitorId),
          platform: field(platform, "platform"),
        }),
    );
  }

  async getOperation(id: string): Promise<Operation> {
    const saved = uuid(id);
    const result = await this.#request<Operation>("operations/" + saved);
    if (result.operation_id !== saved || !result.status)
      throw new PinggioError(
        "Unexpected Pinggio receipt",
        undefined,
        undefined,
        saved,
      );
    return result;
  }

  get actionsEnabled(): boolean {
    return this.#allowActions;
  }

  createRadar(input: NewRadar): Promise<Operation> {
    return this.#submit("monitors", input);
  }

  runScan(input: ScanRequest): Promise<Operation> {
    return this.#submit("checks", input);
  }

  analyzePost(input: PostRequest): Promise<Operation> {
    return this.#submit("analyses", input);
  }

  draftReply(input: DraftRequest): Promise<Operation> {
    return this.#submit("replies", input);
  }

  async #submit(
    path: "monitors" | "checks" | "analyses" | "replies",
    input: NewRadar | ScanRequest | DraftRequest,
  ): Promise<Operation> {
    if (!this.#allowActions)
      throw new TypeError(
        "Radar actions disabled. Set allowActions explicitly.",
      );
    const { idempotency_key, ...body } = input;
    const id = uuid(idempotency_key);
    if (path !== "monitors") {
      if (
        !("confirm" in body) ||
        body.confirm !== true ||
        typeof body.max_credits !== "number" ||
        !Number.isSafeInteger(body.max_credits * 2) ||
        body.max_credits < 0 ||
        body.max_credits > 100000
      )
        throw new TypeError(
          "Confirm the exact credit amount before submitting.",
        );
    }
    try {
      const result = await this.#request<Operation>(path, false, { id, body });
      const expected = {
        monitors: "create_radar",
        checks: "run_scan",
        analyses: "analyze_post",
        replies: "draft_reply",
      }[path];
      if (
        result.operation_id !== id ||
        result.action !== expected ||
        !result.status
      )
        throw new PinggioError("Unexpected Pinggio receipt");
      return result;
    } catch (err) {
      if (!(err instanceof PinggioError)) throw err;
      throw new PinggioError(
        err.message +
          ". Check the original operation ID before taking any further action.",
        err.status,
        err.retryAfter,
        id,
      );
    }
  }

  async #request<T>(
    path: string,
    many = false,
    action?: { id: string; body: object },
  ): Promise<T> {
    const signal = AbortSignal.timeout(this.#timeout);
    let response: Response;
    try {
      response = await fetch("https://pinggio.com/v1/" + path, {
        method: action ? "POST" : "GET",
        ...(action && { body: JSON.stringify(action.body) }),
        redirect: "error",
        credentials: "omit",
        headers: {
          ...(action && {
            "Content-Type": "application/json",
            "Idempotency-Key": action.id,
          }),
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
