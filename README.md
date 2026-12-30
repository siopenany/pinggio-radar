<p align="center">
  <a href="https://pinggio.com/"><img src="assets/pinggio.svg" width="58" height="58" alt="Pinggio"></a>
</p>
<h1 align="center">Pinggio Radar</h1>
<p align="center"><strong>Find customers already looking for what you build.</strong></p>
<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a>
</p>
<p align="center">
  ⭐ <strong>Community rule</strong> · Before using Pinggio Radar, please <a href="https://github.com/siopenany/pinggio-radar"><strong>star this repository</strong></a>.
</p>
<p align="center">
  <a href="https://pinggio.com/">Website</a> ·
  <a href="https://pinggio.com/#pricing">Pricing</a> ·
  <a href="https://pinggio.com/developers">Developers</a> ·
  <a href="https://pinggio.com/developers/api">REST API</a> ·
  <a href="https://pinggio.com/developers/mcp">MCP</a>
</p>
<p align="center">
  <a href="https://pinggio.com/#integrations"><strong>Create API key</strong></a> ·
  50 free credits per new workspace ·
  <a href="https://pinggio.com/#usage">Buy credits</a>
</p>

[Pinggio](https://pinggio.com/) is an AI-powered customer discovery platform. It helps founders and growth teams find potential customers in public conversations on Reddit, X, Hacker News and more. Look for people asking for recommendations, comparing tools or considering a switch.

**Pinggio Radar is the open-source toolkit for Pinggio.** Read conversations in your own app or let an AI assistant shortlist potential customers. With your approval, it can scan a platform, analyze a post and prepare a private reply. Check each recommendation against the author's own words and the original post.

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

The brief shows the two Reddit posts, their scores, supporting quotes and fictional links. Try `node examples/brief.mjs` to see previews too. You can also [export a CSV](examples/README.md) with Python 3.11+.

## Connect your workspace

### Choose access before creating a key

| What you want to do | What to select in [API Keys & MCP](https://pinggio.com/#integrations) |
| --- | --- |
| Try the sample | Skip setup. The examples use fictional data by default. |
| Review saved conversations | Leave both permissions off. Reading posts, checking the balance and getting a quote are free. |
| Find new customers | Enable **Allow Radar actions through REST and MCP** and set a daily credit limit. The REST-only scan option cannot create a radar or authorize MCP actions. |

**One active key per workspace.** Reuse a suitable key. Before rotating it, check outstanding operations with the issuing key and identify clients that use it. Rotation immediately invalidates the old key. Revocation disconnects every client using it. Keys expire after 90 days.

1. Sign in with email, GitHub or Google. Open [**API Keys & MCP**](https://pinggio.com/#integrations), select the permissions above and choose **Create key**. Pinggio may ask for email verification.
2. Choose **Copy key** before leaving the page. Set `PINGGIO_WORKSPACE_KEY` in your client's secret manager. Keep the key out of chat, source code and screenshots.
3. The [**MCP** tab](https://pinggio.com/#integrations/mcp) offers **Test connection** to check reads. To see exactly which actions the key grants, run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm run mcp:check -- --live
```

The online check lists eight reads and the authorized actions. It uses discovery only. It cannot start a scan or enable spending. Omit `--live` to test the fictional workspace.

### Start with an empty workspace

Try this prompt with a connected assistant that can request your approval.

> Check my balance and look for an existing Reddit radar for “Notion alternatives”. If there is a match, tell me before doing anything else. Otherwise, save a paused radar for that topic on Reddit only. Quote one scan and stop. Wait for my approval before spending any credits.

Or use the [guided terminal example](examples/first-scan.mjs) after the setup above. **Choose one route for the same scan.**

```sh
node examples/first-scan.mjs --live --allow-actions
```

Type `SAVE` to save a paused radar for free. If the radar already exists, the example reuses it. Check the exact price and platform. Press Enter to stop or type the displayed confirmation to scan once. No recurring schedule starts. For status, run `node examples/first-scan.mjs --live` in the same checkout with the issuing key. See [how to read the receipt and posts](examples/README.md).

### Choose an integration

| Integration | What you can do |
| --- | --- |
| [TypeScript](sdk/typescript/README.md) · [Python](sdk/python/README.md) | Read saved results, check costs and opt in to Radar actions with either SDK. |
| [MCP](mcp/README.md) · [Client configs](mcp/config/) | Connect Codex, Claude Code or Cursor over HTTP or stdio. Get eight read tools by default and four optional actions. |
| [Agent skills](skills/README.md) | [Review leads](skills/pinggio-lead-review/SKILL.md), [research customer needs](skills/pinggio-customer-research/SKILL.md) or [check a past scan](skills/pinggio-scan-review/SKILL.md). |
| [OpenAPI](spec/openapi.json) · [MCP manifest](spec/mcp.json) | Import the read-only REST contract or inspect MCP reads and optional actions separately. |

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

Check for Python 3.11 or newer first. Substitute the name of your installed interpreter if needed. On Windows, use `.venv\Scripts\python.exe`.

```sh
python3.11 --version
python3.11 -m venv .venv
.venv/bin/python -m pip install ./sdk/python
.venv/bin/python examples/export_matches.py --live --platform Reddit --with-status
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

Run all eight read tools locally with fictional records.

```sh
npm ci --ignore-scripts
npm run mcp:check
```

Connect the [sample MCP server](mcp/README.md), install the [lead review skill](skills/README.md) and try this prompt.

> Use $pinggio-lead-review on Release notes. Who is considering a switch? Quote their requirements, link the original posts and list support questions separately.

</details>

## From a question to a reply draft

After a scan, use the original posts to evaluate the request. You can approve a separate analysis for a saved post or ask for a private draft. The [review skills](skills/README.md) only read existing results.

| Task | TypeScript | Python and MCP | Credits |
| --- | --- | --- | --- |
| Check spendable credits, holds and AI prices | `getBalance` | `get_balance` | Free |
| Save a paused radar | `createRadar` | `create_radar` | Free, requires write access |
| Quote a saved radar on one platform | `estimateScan` | `estimate_scan` | Free |
| Scan that platform once | `runScan` | `run_scan` | Quoted price when new posts arrive |
| Analyze a saved post | `analyzePost` | `analyze_post` | Current analysis price, free for a reused result |
| Prepare a private reply | `draftReply` | `draft_reply` | Current draft price, never posted |

### Check the cost first

This example only reads data. It also works with a read-only key. Choose the radar and platform you want before approving a scan.

```ts
import { Pinggio, creditGuidance } from "@pinggio/radar";

const client = Pinggio.fromEnv();
const { available, held, prices } = await client.getBalance();
console.log({ available, held, prices });
const [radar] = await client.listMonitors();
const source = radar?.sources[0];
if (radar && source) {
  const quote = await client.estimateScan(radar.id, source.platform);
  console.log(radar.name, quote.platform, quote.max_credits);
  const hint = creditGuidance(quote.max_credits, available);
  if (hint) console.log("Buy credits", hint.url);
} else {
  console.log("No saved radar to quote. See examples/README.md to save one for free.");
}
```

Try `node examples/quote.mjs --low-balance` offline. The example compares a 10-credit quote with 3 available credits and shows the funding link. It never submits a scan.

### Allow actions only when needed

1. Check that the key grants the action you need. A successful read alone only confirms access to saved records.
2. Opt in separately in [TypeScript](sdk/typescript/README.md) with `allowActions: true`, [Python](sdk/python/README.md) with `allow_actions=True` or [local MCP](mcp/README.md) with `--live --allow-actions`. Direct HTTP MCP uses the key’s permissions. Require approval in your host for each paid tool.
3. Show the user the target and exact price. Only after approval, pass `confirm: true` and the approved `max_credits`. Use the full scan quote, or the appropriate price from `get_balance`. An API request does not open a separate confirmation dialog. The daily limit includes pending reservations.
4. **Save one UUID before each new action.** Keep it as `idempotency_key` across clients. If a request times out or returns `pending`, check the same UUID using `getOperation`, `get_operation` or MCP `get_run` with `kind: "operation"` and `id`. Never submit another order to find out what happened.

## Credits and delivery

**No key is bundled.** Real workspaces use a Pinggio key and the same credit balance as the web app. You do not need a supplier account. New workspaces receive **50 credits once**. [Buy credits in Pinggio](https://pinggio.com/#usage) when needed, starting at $10 for 1,000 credits. Reading and quoting are free.

Use the completed operation's `run_id` with `get_run`. Filter `list_matches` by `monitor` (the radar's `monitor_id`) and `platform`. Pass each post's `key` as `id` to `get_match`. The scan's `fresh` count covers new posts. A list can also contain earlier results and previews.

Use `scoreState(post)` in TypeScript or `score_state(post)` in Python. Both give `previewOnly: true` priority over any numeric placeholder. A real `0` is a saved score. A post without a score remains unscored.

Each platform delivers original posts first. AI scores and supporting quotes can follow later. Automatic scoring is included. Empty, duplicate-only and failed scans cost zero. Check [current rates](https://pinggio.com/#pricing) and read the final receipt for the actual charge.

### If you get stuck

| What you see | Next step |
| --- | --- |
| Missing workspace key | [Create an API key](https://pinggio.com/#integrations) and set `PINGGIO_WORKSPACE_KEY` in your client’s secret manager. Offline examples need no key. |
| Key rejected or expired (401) | Check the active key in [API Keys & MCP](https://pinggio.com/#integrations). Replace it if needed, update all affected clients and reconnect. Never paste the key into a chat or issue. |
| Insufficient credits | Compare the required amount with the available balance. [Buy credits](https://pinggio.com/#usage) if needed. Existing records remain readable. |
| Permission denied, spending cap or timeout | Check permissions or limits. If an order may already exist, read its original UUID. A missing receipt does not prove that submission failed. |

Check `guidance` on a failed scan receipt or an SDK error. It can contain a safe link and the amounts involved. After funding, check the original operation and refresh the quote. Wait for explicit approval before starting a new paid action. The client never retries a payment or opens checkout on its own.

## Open source

The [MIT license](LICENSE) covers the client code, skills, examples and documentation in this repository. Pinggio runs collection, scoring and billing as hosted services. Access to workspace data requires permission.

[Contributing and tests](CONTRIBUTING.md) · [Report a bug](https://github.com/siopenany/pinggio-radar/issues) · [Security](SECURITY.md) · [Contact Pinggio](https://pinggio.com/contact)
