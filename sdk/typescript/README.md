# Pinggio Radar for TypeScript

A typed ESM client for the [Pinggio workspace API](https://pinggio.com/developers/api). Runs on Node.js 22.15+ with native `fetch` and no runtime dependencies. Use it in a trusted server process or CLI.

## Install from source

From the [repository root](https://github.com/siopenany/pinggio-radar), build the workspace package.

```sh
npm ci --ignore-scripts
npm run build
```

The workspace can now import `@pinggio/radar`. To use the SDK in another project, create a local tarball and install the resulting file in that project.

```sh
npm pack --workspace @pinggio/radar
# From your app directory, point npm at the tarball you just created.
npm install /path/to/pinggio-radar/pinggio-radar-0.3.0.tgz
```

## Read saved results

Before creating a key in [API Keys & MCP](https://pinggio.com/#integrations), choose the access you need. Keep both permissions off for reads. To save a radar and run a scan, enable **Allow Radar actions through REST and MCP** and set a daily credit limit. The older REST-only scan option cannot save a radar. Store `PINGGIO_WORKSPACE_KEY` in a secret manager. Keep it out of browser bundles.

One key is active per workspace. Check outstanding operations with their issuing key before rotating. Rotation immediately invalidates the old key. Reconnect each client after updating its secret.

```ts
import { Pinggio, PinggioError, PinggioKeyError, scoreState, type Match } from "@pinggio/radar";

try {
  const client = Pinggio.fromEnv({ timeoutMs: 30_000 });
  const posts: Match[] = await client.listMatches({ platform: "Reddit" });
  const scored = posts.filter(post => scoreState(post) === "scored");
  const previews = posts.filter(post => scoreState(post) === "preview");
  console.log({
    total: posts.length, scored: scored.length, previews: previews.length,
    unscored: posts.length - scored.length - previews.length,
  });
} catch (error) {
  if (!(error instanceof PinggioError || error instanceof PinggioKeyError)) throw error;
  console.error(error.message);
}
```

These reads resolve to the `data` value in the [REST response](https://pinggio.com/openapi.json). `scoreState(post)` returns `"preview"` first for `previewOnly: true`, `"scored"` for a finite number including zero, and `"unscored"` otherwise. Lists, details and analysis receipts omit placeholder scores and retain the post text, evidence and source link when available.

### Help the user continue

Check `error.guidance` or a failed scan's `receipt.guidance`. Use its `message` and `url` in your app. The SDK builds both locally. A missing key points to [Create key](https://pinggio.com/#integrations). A rejected, expired or revoked key points to the same page to check the active key, update `PINGGIO_WORKSPACE_KEY` and reconnect.

For `insufficient_credits`, show `required_credits` and `available_credits` alongside [Buy credits](https://pinggio.com/#usage). For a read-only preview, call `creditGuidance(quote.max_credits, balance.available)`. It returns `undefined` without a shortfall. A spending limit, permission denial or timeout is not a funding request. Top-ups do not grant approval to submit an action.

| Method | Resolves to |
| --- | --- |
| `listMonitors()` | `Radar[]` |
| `listMatches({ monitor, platform })` | `Match[]` with either, both or neither filter |
| `getMatch(key)` | `Match` |
| `getInsights()` | `Insights` |
| `listRuns()` | `Run[]` |
| `getRun(id)` | `Run` |
| `getUsage()` | `Usage` |
| `getBalance()` | `Balance` |
| `estimateScan(monitorId, platform)` | `ScanQuote` |
| `getOperation(uuid)` | `Operation` for the issuing key |

Use the radar's `id` for `monitor` and the post's `key` for `getMatch`. Pass identifiers unchanged. The client encodes them once.

For a key supplied at runtime use `new Pinggio(workspaceKey, { timeoutMs: 30_000 })`. The timeout includes reading the response. There are no automatic retries or redirects. `PinggioError.status` and `.retryAfter` are set when available. Invalid local inputs raise `TypeError` or `RangeError`.

## Quote without spending

`getBalance()` returns `available`, `held` and the current `prices.analyze_post` and `prices.draft_reply`. Held credits are already excluded from the available amount. Use `estimateScan(radar.id, platform)` to get a `ScanQuote`. A quote reserves nothing. If `max_credits` is null, choose an available platform instead of guessing a price.

## Optional Radar actions

Set `allowActions: true` only in a trusted process. `client.actionsEnabled` reflects local opt-in. In the checkout, `npm run mcp:check -- --live` lists the key's MCP grants without spending credits. For an empty workspace, try the [guided first scan](https://github.com/siopenany/pinggio-radar/blob/main/examples/README.md) or build your own flow below.

| Method | Fields in addition to `idempotency_key` | Effect |
| --- | --- | --- |
| `createRadar` | `name`, `query`, `platforms`, optional `goal`, `exclude`, `language` | Save a paused radar for free. Read `monitor_id` from the receipt. |
| `runScan` | Full quote and `confirm: true` | Check one platform once. No recurring schedule. |
| `analyzePost` | Saved post `id` from `match.key`, exact `max_credits`, `confirm: true` | Score the saved text or reuse the existing analysis at no extra cost. |
| `draftReply` | Same approval fields at the draft price, optional `tone` and `length` | Generate one private draft. Existing drafts are protected. |

The following functions do nothing until called. Generate a UUID with `crypto.randomUUID()` and persist it with the intended action **before** sending. Use different UUIDs for saving a radar and scanning it. Show the user the exact quote and bind approval to that target and amount. Your app supplies the confirmation UI.

```ts
import { Pinggio, type ScanQuote } from "@pinggio/radar";

export async function savePaused(savedId: string) {
  const client = Pinggio.fromEnv({ allowActions: true });
  return client.createRadar({
    name: "Changelog buyers",
    query: "looking for a changelog tool",
    platforms: ["Reddit"],
    idempotency_key: savedId,
  });
}

export async function scanOnce(
  savedId: string,
  quote: ScanQuote,
  askUser: (quote: Readonly<ScanQuote>) => Promise<boolean>,
) {
  const snapshot = Object.freeze({ ...quote });
  if (snapshot.max_credits === null || (await askUser(snapshot)) !== true) return;
  const client = Pinggio.fromEnv({ allowActions: true });
  return client.runScan({ ...snapshot, idempotency_key: savedId, confirm: true });
}
```

## Read the original receipt

Every write returns an `Operation`. Use `getOperation(savedId)` with the issuing key to read it again for free. A successful scan includes `run_id` for `getRun`. A completed analysis can include `match`, and a completed draft can include `draft`. The receipt’s `credits` reports the settled charge when known.

If an action times out, `PinggioError.operationId` retains the original UUID. For `pending`, check that same ID later. For an unclear outcome, `review`, `failed`, `expired`, HTTP 409 or a missing receipt, inspect the workspace before any further action. Never create a second order to check a first one. After a rate limit, honor `retryAfter` for the next read.

After a completed scan, use `getRun(run_id)` to read `fresh` and `ids`. To browse saved records, call `listMatches({ monitor: monitor_id, platform })` then `getMatch(post.key)`. Compare keys with `ids` when reporting a single scan. A saved list can include earlier results and previews.

Try the [brief example](https://github.com/siopenany/pinggio-radar/blob/main/examples/brief.mjs) offline with `npm run demo`.
