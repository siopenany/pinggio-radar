![Pinggio Radar — Open tools for customer discovery](assets/radar.svg)

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> &nbsp; / &nbsp;
  <a href="https://pinggio.com/developers/api">API</a> · <a href="https://pinggio.com/developers/mcp">MCP</a> · <a href="LICENSE">MIT</a>
</p>

# Pinggio Radar

**Find the people asking for what you build.** Turn conversations saved in [Pinggio](https://pinggio.com/) into a shortlist with the author's exact words and a link to the original post.

Use the TypeScript and Python SDKs in your own app, or connect an AI assistant through MCP. The examples run offline with fictional data. The workspace tools only read existing results.

## Try it in a minute

Clone the repository and run the brief with Node.js 22.15+. No account, key or package install is needed for this example.

```sh
git clone https://github.com/siopenany/pinggio-radar.git
cd pinggio-radar
node examples/brief.mjs
```

The first result shows why someone is considering a switch.

```text
Pinggio · fictional workspace
5 posts · 4 scored · 1 unscored

94  Reddit / Moving off our changelog tool
    “We need a changelog with private updates for beta users.”
    https://posts.example/reddit/41
```

Compare it with the other Reddit post using `node examples/brief.mjs --platform Reddit`. That author needs help fixing a link. Both mention a changelog, but only one describes a buying decision.

Prefer Python? Run `python3 examples/export_matches.py --platform Reddit` with Python 3.11+ for CSV output. The [sample workspace](examples/workspace.json) includes zero scores, missing scores and a preview. The `.example` links are fictional.

## Choose a starting point

| I want to… | Start here |
| --- | --- |
| Build a lead inbox with typed results | [TypeScript SDK](sdk/typescript/README.md) |
| Export conversations for research | [Python SDK](sdk/python/README.md) · [CSV example](examples/export_matches.py) |
| Connect Codex, Claude Code or Cursor | [MCP setup](mcp/README.md) · [Client configs](mcp/config/) |
| Ask an agent to review saved evidence | [Three agent skills](skills/README.md) |
| Check a recorded scan and its cost | [Scan review](skills/pinggio-scan-review/SKILL.md) |
| Build another integration | [OpenAPI](spec/openapi.json) · [MCP manifest](spec/mcp.json) |

## Use an AI assistant

Try all six MCP tools locally. The check starts a temporary stdio server, reads the sample and exits.

```sh
npm ci --ignore-scripts
npm run mcp:check
```

Connect the [local sample or hosted workspace](mcp/README.md) to your assistant, then install a [skill](skills/README.md). Try this with the sample radar.

> Use $pinggio-lead-review on Release notes. Who wants to switch tools? Quote the requirement, link the original and separate support requests.

The agent can review saved posts, compare pain points and explain recorded scans. It cannot start a new scan, spend Pinggio credits or send a reply through these tools.

## Connect your workspace

1. Create a read-only workspace key in [Pinggio → API & MCP](https://pinggio.com/#integrations/mcp).
2. Use your secret manager to expose it as `PINGGIO_WORKSPACE_KEY` to the process that needs it. Keep the key out of source, chat and browser bundles.
3. Pick one of the two SDKs below. Commands run from this repository. Both clients are available here as source.

### TypeScript and Node.js

```sh
npm ci --ignore-scripts
npm run build
node examples/brief.mjs --live --platform Reddit
```

```ts
import { Pinggio } from "@pinggio/radar";

const client = Pinggio.fromEnv();
const posts = await client.listMatches({ platform: "Reddit" });
const scored = posts.filter(post => post.score !== undefined);
console.log(scored.length, "scored posts");
```

### Python

```sh
python3 -m venv .venv
.venv/bin/python -m pip install ./sdk/python
.venv/bin/python examples/export_matches.py --live --platform Reddit
```

```python
from pinggio_radar import Pinggio

client = Pinggio.from_env()
posts = client.list_matches(platform="Reddit")
scored = [post for post in posts if "score" in post]
print(len(scored), "scored posts")
```

On Windows, use `.venv\Scripts\python.exe`. For both SDKs, use the radar's `id` to filter by `monitor`. Preserve the original `key` to fetch a post. A score of `0` is a real result. An absent score means there is no score to report.

## What is included

Pinggio Radar is the open-source integration toolkit for the hosted Pinggio service. The SDKs cover seven read-only REST endpoints. MCP provides six tools. Scan history listing is available through REST.

The [MIT license](LICENSE) covers the code and documentation here. The hosted application, data collection, scoring and billing services are outside this repository. Workspace access requires permission. Rights to third-party posts remain with their authors.

[Examples](examples/README.md) · [Contributing and tests](CONTRIBUTING.md) · [Security](SECURITY.md) · [Report a bug](https://github.com/siopenany/pinggio-radar/issues)
