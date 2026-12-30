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
npm install /path/to/pinggio-radar/pinggio-radar-0.1.0.tgz
```

## Read saved results

Supply a read-only key from [API Keys & MCP](https://pinggio.com/#integrations) as `PINGGIO_WORKSPACE_KEY` through a secret manager. Keep it out of browser bundles.

```ts
import { Pinggio, PinggioError, type Match } from "@pinggio/radar";

const client = Pinggio.fromEnv({ timeoutMs: 30_000 });
try {
  const posts: Match[] = await client.listMatches({ platform: "Reddit" });
  const scored = posts.filter(post => typeof post.score === "number");
  console.log(`${scored.length} of ${posts.length} posts have a score`);
} catch (error) {
  if (!(error instanceof PinggioError)) throw error;
  console.error("Workspace read failed", error.status);
}
```

Each method resolves to the `data` value in the [REST response](https://pinggio.com/openapi.json). Optional fields stay absent when unavailable. A score of `0` is a recorded score.

| Method | Resolves to |
| --- | --- |
| `listMonitors()` | `Radar[]` |
| `listMatches({ monitor, platform })` | `Match[]` with either, both or neither filter |
| `getMatch(key)` | `Match` |
| `getInsights()` | `Insights` |
| `listRuns()` | `Run[]` |
| `getRun(id)` | `Run` |
| `getUsage()` | `Usage` |

Use the radar's `id` for `monitor` and the post's `key` for `getMatch`. Pass identifiers unchanged. The client encodes them once.

For a key supplied at runtime use `new Pinggio(workspaceKey, { timeoutMs: 30_000 })`. The timeout includes reading the response. There are no automatic retries or redirects. `PinggioError.status` and `.retryAfter` are set when available. Invalid local inputs raise `TypeError` or `RangeError`.

Try the [brief example](https://github.com/siopenany/pinggio-radar/blob/main/examples/brief.mjs) offline with `npm run demo`.
