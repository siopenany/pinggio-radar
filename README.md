<p align="center">
  <a href="https://pinggio.com/"><img src="assets/pinggio.svg" width="58" height="58" alt="Pinggio"></a>
</p>
<h1 align="center">Pinggio Radar</h1>
<p align="center"><strong>Find customers already looking for what you build.</strong></p>
<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a>
</p>
<p align="center">
  <a href="https://pinggio.com/">Website</a> ·
  <a href="https://pinggio.com/#pricing">Pricing</a> ·
  <a href="https://pinggio.com/developers">Developers</a> ·
  <a href="https://pinggio.com/developers/api">REST API</a> ·
  <a href="https://pinggio.com/developers/mcp">MCP</a>
</p>

[Pinggio](https://pinggio.com/) is an AI-powered customer discovery platform. It helps founders and growth teams find potential customers in public conversations on Reddit, X, Hacker News and more. Look for people asking for recommendations, comparing tools or considering a switch.

**Pinggio Radar is the open-source toolkit for Pinggio.** Bring saved conversations into your app, export them for research or ask an AI assistant to shortlist potential customers. Check each recommendation against the author's own words and the original post.

## Find customers with Pinggio

| Goal | Where to start |
| --- | --- |
| Find your first customers | [Describe your product](https://pinggio.com/find-your-first-10-users) or enter its URL. Choose where to look and run a search. |
| Catch new requests | [Choose a platform](https://pinggio.com/tools) and schedule a radar to watch for new conversations. |
| Review a potential lead | Read the highlighted passage, open the original thread and check **Related posts** for context. |
| Bring leads into your app | Read saved posts with the [TypeScript SDK](sdk/typescript/README.md) or export a [CSV with Python](examples/export_matches.py). |
| Ask an AI assistant | Connect [MCP](mcp/README.md) and use the [lead review skill](skills/pinggio-lead-review/SKILL.md) to compare requests. |

### Which conversation would you follow up on?

Two authors mention a changelog. Only one is choosing a new tool. These fictional posts come from the [sample workspace](examples/workspace.json).

| What the author wrote | What to do next |
| --- | --- |
| “Our renewal is in March. We need a changelog with private updates for beta users.” | They have a deadline and a requirement. Ask how they manage access for beta users today. |
| “Our changelog link breaks on mobile. How do I fix the CSS?” | They need help with an existing page. Offer troubleshooting advice and leave them off the sales shortlist. |

## Try Pinggio Radar locally

Run the same comparison with Node.js 22.15+. This example works offline without a Pinggio account, API key or package install.

```sh
git clone https://github.com/siopenany/pinggio-radar.git
cd pinggio-radar
node examples/brief.mjs --platform Reddit
```

The brief shows both posts with their saved scores, supporting quotes and fictional source links. For a CSV, run `python3 examples/export_matches.py --platform Reddit` with Python 3.11+. The [examples](examples/README.md) also cover a post without a score and a search with no results.

## Connect your workspace

1. Sign in to Pinggio with an email code, GitHub or Google. Select [**API Keys & MCP**](https://pinggio.com/#integrations) in the workspace sidebar.
2. In the **Pinggio API key** panel at the top, choose **Create key**. Leave scan access off. If you already saved a key for this workspace, reuse it.
3. Choose **Copy key** before leaving the page. Store it in a secret manager and pass it to your client as `PINGGIO_WORKSPACE_KEY`. Keep it out of source code and chat.
4. For MCP, open the [**MCP** tab](https://pinggio.com/#integrations/mcp) and choose **Test connection**. This checks read access without starting a scan.

Each workspace has one active key, shared by REST and MCP. Keys expire after 90 days. **Rotate key** replaces the current key immediately after confirmation. **Revoke** disconnects all clients using it.

| Integration | What you can do |
| --- | --- |
| [TypeScript](sdk/typescript/README.md) · [Python](sdk/python/README.md) | Read radars, matches, insights, scan history and credit usage through seven REST endpoints. |
| [MCP](mcp/README.md) · [Client configs](mcp/config/) | Give Codex, Claude Code or Cursor six read-only tools. Connect directly over HTTP or use the local stdio adapter. |
| [Agent skills](skills/README.md) | [Review leads](skills/pinggio-lead-review/SKILL.md), [research customer needs](skills/pinggio-customer-research/SKILL.md) or [check a past scan](skills/pinggio-scan-review/SKILL.md). |
| [OpenAPI](spec/openapi.json) · [MCP manifest](spec/mcp.json) | Build a client in another language or inspect the public interface. |

<details>
<summary><strong>TypeScript and Node.js</strong> · Read saved Reddit posts</summary>

Install and build from the repository root. The `--live` flag selects your workspace.

```sh
npm ci --ignore-scripts
npm run build
node examples/brief.mjs --live --platform Reddit
```

```ts
import { Pinggio } from "@pinggio/radar";

const client = Pinggio.fromEnv();
const posts = await client.listMatches({ platform: "Reddit" });
const quoted = posts.filter(
  post => post.evidence && post.body?.includes(post.evidence)
);
console.log(quoted.length, "posts with a matching quote");
```

</details>

<details>
<summary><strong>Python</strong> · Export saved Reddit posts</summary>

Install from the repository root. On Windows, use `.venv\Scripts\python.exe`.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install ./sdk/python
.venv/bin/python examples/export_matches.py --live --platform Reddit
```

```python
from pinggio_radar import Pinggio

client = Pinggio.from_env()
posts = client.list_matches(platform="Reddit")
quoted = [
    p for p in posts
    if p.get("evidence") and p["evidence"] in p.get("body", "")
]
print(len(quoted), "posts with a matching quote")
```

</details>

<details>
<summary><strong>MCP and skills</strong> · Review the fictional workspace with an assistant</summary>

Run all six tools locally with fictional records.

```sh
npm ci --ignore-scripts
npm run mcp:check
```

Connect the [sample MCP server](mcp/README.md), install the [lead review skill](skills/README.md) and try this prompt.

> Use $pinggio-lead-review on Release notes. Who is considering a switch? Quote their requirements, link the original posts and list support questions separately.

</details>

## Credits and delivery

**Reading saved results is free.** These SDKs and MCP tools cannot start scans, spend Pinggio credits or post replies.

New Pinggio workspaces receive **50 credits once**. In the hosted workspace, each platform delivers posts independently. Original posts appear first, followed by AI scores and supporting quotes. Automatic scoring is included in the scan price. Scans with no new posts are free. See [current rates and the cost calculator](https://pinggio.com/#pricing).

## Open source

The [MIT license](LICENSE) covers the client code, skills, examples and documentation in this repository. Pinggio runs collection, scoring and billing as hosted services. Access to workspace data requires permission.

[Contributing and tests](CONTRIBUTING.md) · [Report a bug](https://github.com/siopenany/pinggio-radar/issues) · [Security](SECURITY.md) · [Contact Pinggio](https://pinggio.com/contact)
