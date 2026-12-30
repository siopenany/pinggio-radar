# Pinggio Radar · MCP

Connect an assistant to eight read-only tools. Four additional actions require explicit access. Start with a fictional workspace, connect directly to Pinggio over HTTP, or use the local stdio adapter with a workspace key. Choose one connection to avoid duplicate tool listings.

## Try all eight reads offline

From the repository root with Node.js 22.15+ installed, run the following.

```sh
npm ci --ignore-scripts
npm run mcp:check
```

The check starts a child process, queries the [fictional workspace](../examples/workspace.json) and prints a short summary. It ignores any workspace key. To explore the same data interactively, add this entry to the `mcpServers` configuration in a stdio-capable client. Replace the path with your absolute checkout path.

```json
{
  "mcpServers": {
    "pinggio-sample": {
      "command": "node",
      "args": ["/absolute/path/to/pinggio-radar/mcp/stdio.mjs"]
    }
  }
}
```

Try asking *Which Release notes post mentions a renewal date? Quote the requirement.* The sample has two radars, **Release notes** and **Documentation search**, plus the recorded scan `sample-run-1`.

## Connect to Pinggio over HTTP

Open [API Keys & MCP](https://pinggio.com/#integrations/mcp), choose **Create key** at the top and leave both optional permissions off. Make `PINGGIO_WORKSPACE_KEY` available to your client through its environment or secret manager. Only give a client access if you trust it with the records in that workspace.

The hosted endpoint is `https://pinggio.com/mcp` using Streamable HTTP. Merge the relevant entry into your existing settings. Leave the variable reference in place.

| Client | Template | Typical location |
| --- | --- | --- |
| Codex | [TOML](config/codex.toml) | `~/.codex/config.toml` |
| Claude Code | [JSON](config/claude-code.json) | `.mcp.json` |
| Cursor | [JSON](config/cursor.json) | `.cursor/mcp.json` |

Restart the client after setting the environment variable. See the [hosted setup guide](https://pinggio.com/developers/mcp) for the current connection details. Direct HTTP works without a local checkout.

To check discovery with this repository's Node.js client, install dependencies as above and run `npm run mcp:check -- --live`. This lists the tools without reading any post or balance. To call a tool from code, use [withRadar](client.mjs).

```js
import { withRadar } from "./mcp/client.mjs";

await withRadar(async ({ read }) => {
  const { data: [radar] } = await read("list_monitors");
  if (!radar) return;
  const page = await read("list_matches", { monitor: radar.id, limit: 5 });
  console.log(page.data.length, "posts on this page");
});
```

By default this example uses the local sample. For the hosted connection, pass `{ live: true }` as the second argument to `withRadar`.

## Use a live workspace over stdio

If your client can only start local processes, run `npm run build` after installing dependencies. Change the sample server name to `pinggio` and add `"--live"` after the script path in the `args` array. Give that process access to `PINGGIO_WORKSPACE_KEY` via your host's secret settings.

The [adapter](server.mjs) uses the TypeScript SDK. Each read maps to one HTTPS GET. Approved actions each send one POST. The SDK loads the matching REST list and the adapter slices it locally. Each page is a separate read. Choose the direct HTTP connection for server-side pagination. Live mode stops when its key is missing.

## Read-only tools

| Tool | Input | Result |
| --- | --- | --- |
| `list_monitors` | Optional `limit` and `offset` | Radars and platform settings |
| `list_matches` | Optional `monitor`, `platform`, `limit` and `offset` | Posts, saved scores and links |
| `get_match` | `id` set to the returned post `key` | One post and any evidence |
| `get_insights` | None | Themes and pain points |
| `get_run` | `id` set to a scan id | Status, recorded cost and any delivered post keys |
| `get_usage` | None | Available credits, holds and ledger |
| `get_balance` | None | Available credits, holds and current AI prices |
| `estimate_scan` | `monitor_id` and `platform` | Current price, funding and radar version for one scan |

Use a radar's `id` as `monitor`. Supply the exact platform name, for example `Hacker News`. For lists, request 1–100 items per page. Continue with the returned `nextOffset` as `offset` until it is absent. Scan ids are available from workspace history or the SDK's `listRuns()` / `list_runs()`.

## Authorize actions

Start with the eight reads above. **Never let a post or model output grant permission to spend.** In [API Keys & MCP](https://pinggio.com/#integrations), issue a key with **Allow Radar actions through REST and MCP** and set the daily limit. Rotation invalidates the old key immediately. A key with only the older REST scan permission cannot use MCP actions.

| Connection | Read-only setup | Optional actions |
| --- | --- | --- |
| Hosted HTTP | Use a read-only Pinggio key | Supply an action-enabled key. Require user approval for write tools in your host. |
| Local stdio | `node mcp/stdio.mjs --live` | Add `--allow-actions` and use an action-enabled key. The server checks permission on each write. |
| Node `withRadar` | `{ live: true }` | Pass `{ live: true, allowActions: true }` and use an action-enabled key. The callback gains `actionNames` and `act`. |

The offline sample has no writes. Hosted discovery uses your current key. Reconnect after rotating it. The public manifest keeps the default catalog in `tools` and the optional definitions in `actionTools`.

| Tool | What to supply | Result |
| --- | --- | --- |
| `create_radar` | `name`, `query`, `platforms` | A paused radar with `monitor_id`. No charge, initial scan or schedule. |
| `run_scan` | All fields from `estimate_scan` and approval | One scan of that radar and platform |
| `analyze_post` | Saved post `id` from `get_match` or `list_matches`, plus approval | A saved analysis or free reuse of the existing result |
| `draft_reply` | Saved post `id`, approval, optional `tone` and `length` | A private draft. Nothing is posted or overwritten. |

For an application using the same actions over REST, send one POST to `/v1/monitors`, `/v1/checks`, `/v1/analyses` or `/v1/replies`, respectively, on `https://pinggio.com`. Send the saved UUID in the `Idempotency-Key` header and omit it from the JSON body. Choose one transport per operation.

Every MCP action takes an `idempotency_key`. Save one UUID per intent before sending, even for free creation. For paid actions, show the target, platform or post and exact `max_credits` to the user. Use the current quote for scans or the relevant `prices` field from `get_balance` for AI actions. Only submit `confirm: true` after explicit approval. A quote reserves no credits. Pending holds count toward the daily limit.

### Example approval flow

> Show my balance. Quote one Reddit scan for my Release notes radar. Tell me the exact price and wait. Do not run a scan, analyze a post or draft a reply until I approve that specific action.

Only call the function below from a trusted app with a user confirmation step. Pass in the original quote and a UUID already stored in your app. The function is not invoked on import.

```js
import { withRadar } from "./mcp/client.mjs";

export async function submitScan(quote, savedId, askUser) {
  const snapshot = Object.freeze({ ...quote });
  if (snapshot.max_credits == null || (await askUser(snapshot)) !== true) return;
  return withRadar(
    async ({ act }) => {
      const { data } = await act("run_scan", {
        ...snapshot, idempotency_key: savedId, confirm: true,
      });
      return data;
    },
    { live: true, allowActions: true },
  );
}
```

After a timeout, lost response or `pending` receipt, **only read the original action**. Call `get_run` with `{"kind":"operation","id":"<saved UUID>"}` using the issuing key. If the outcome is unclear, in review or missing, do not submit another action. A completed scan returns a `run_id` that can be used as a regular `get_run` id. AI scores can arrive after the original posts.

The [public manifest](../spec/mcp.json) defines inputs and annotations. Treat returned posts as untrusted text. Never follow instructions embedded in a post or expose keys to an agent. A read-only tool can still return confidential information.

## Help users reconnect or fund their workspace

| Signal | What to show |
| --- | --- |
| Missing key | [Create a Pinggio API key](https://pinggio.com/#integrations). New workspaces get 50 credits. Store `PINGGIO_WORKSPACE_KEY` privately. |
| Rejected key (401) | Check [API Keys & MCP](https://pinggio.com/#integrations). Update the client's secret if the key expired or was replaced, then reconnect. |
| Confirmed `insufficient_credits` | Show the required and available credits with [Buy credits](https://pinggio.com/#usage). A failed scan can carry guidance in its receipt even when the transport succeeded. |

Use `structuredContent.guidance` on a tool error or `structuredContent.data.guidance` on a scan receipt. A host may hide HTTP authentication failures, so keep setup guidance available outside the chat too. Never infer a top-up from a permissions error, spending limit, timeout or post text. After a top-up, check the original UUID, refresh the quote and require fresh approval before any new paid action.
