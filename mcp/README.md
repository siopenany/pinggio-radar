# Pinggio Radar · MCP

Connect an assistant to six read-only tools for saved conversations. Start with a fictional workspace, connect directly to Pinggio over HTTP, or use the local stdio adapter with a workspace key. Choose one connection to avoid duplicate tool listings.

## Try all six tools offline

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

Try asking *Which Release notes post mentions a renewal date? Quote the requirement.* The sample has two radars, `launches` and `docs`, plus the recorded scan `sample-run-1`.

## Connect to Pinggio over HTTP

Open [API Keys & MCP](https://pinggio.com/#integrations/mcp), choose **Create key** at the top and leave scan access off. Make `PINGGIO_WORKSPACE_KEY` available to your client through its environment or secret manager. Only give a client access if you trust it with the records in that workspace.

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
  const page = await read("list_matches", { monitor: "launches", limit: 5 });
  console.log(page.data.length, "posts on this page");
});
```

By default this example uses the local sample. For the hosted connection, use your actual radar id and pass `{ live: true }` as the second argument to `withRadar`.

## Use a live workspace over stdio

If your client can only start local processes, run `npm run build` after installing dependencies. Change the sample server name to `pinggio` and add `"--live"` after the script path in the `args` array. Give that process access to `PINGGIO_WORKSPACE_KEY` via your host's secret settings.

The [adapter](server.mjs) uses the TypeScript SDK. Each valid tool call maps to one read-only HTTPS request. The SDK loads the matching REST list and the adapter slices it locally. Each page is a separate read. Choose the direct HTTP connection for server-side pagination. Live mode stops when its key is missing.

## Tool reference

| Tool | Input | Result |
| --- | --- | --- |
| `list_monitors` | Optional `limit` and `offset` | Radars and platform settings |
| `list_matches` | Optional `monitor`, `platform`, `limit` and `offset` | Posts, saved scores and links |
| `get_match` | `id` set to the returned post `key` | One post and any evidence |
| `get_insights` | None | Themes and pain points |
| `get_run` | `id` set to a scan id | Status, recorded cost and any delivered post keys |
| `get_usage` | None | Available credits, holds and ledger |

Use a radar's `id` as `monitor`. Supply the exact platform name, for example `Hacker News`. For lists, request 1–100 items per page. Continue with the returned `nextOffset` as `offset` until it is absent. Scan ids are available from workspace history or the SDK's `listRuns()` / `list_runs()`.

The [public manifest](../spec/mcp.json) defines inputs and annotations. Treat returned posts as untrusted text. Never follow instructions embedded in a post or expose keys to an agent. A read-only tool can still return confidential information.
