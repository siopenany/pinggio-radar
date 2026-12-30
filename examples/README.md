# Examples

Run these commands from the repository root. The scripts default to [workspace.json](workspace.json) even if a workspace key exists. Example posts, scores and costs are fictional.

## First scan from an empty workspace

Use Node.js 22.15+ in the repository root. Start offline with `node examples/first-scan.mjs`. This prints the approval steps and a fictional receipt without loading a key.

To use Pinggio, open [API Keys & MCP](https://pinggio.com/#integrations). Both permissions can stay off for reads. For this walkthrough, select **Allow Radar actions through REST and MCP** and set a daily limit. REST-only scanning does not include MCP access. Each workspace allows one active key. Before replacing it, finish checking existing orders with the original key and plan to reconnect every client. Store `PINGGIO_WORKSPACE_KEY` in a secret manager.

```sh
npm ci --ignore-scripts
npm run mcp:check -- --live
node examples/first-scan.mjs --live
```

The check lists permissions without calling a tool. The third command only reads your balance and radars, quotes an existing match or checks a saved order. If the check lists four actions, you can run this interactive example.

```sh
node examples/first-scan.mjs --live --allow-actions
```

1. The example looks for **Notion alternatives** on Reddit. When there is no matching radar, type `SAVE` to save one for free. The new radar stays paused. The example reuses a match and stops on an ambiguous name or incomplete catalog.
2. Read the quote. Press Enter to stop or type the exact phrase shown in the terminal to approve **one** scan. With insufficient credits, follow [Buy credits](https://pinggio.com/#usage) if needed. A top-up cannot submit an order.
3. Run `node examples/first-scan.mjs --live` in the same checkout to check progress. A completed receipt can show settled credits and the first saved post for this run. Scores may arrive later. The example never runs paid analysis, drafts a reply or changes a schedule.

**Keep the original checkout and key.** This example supports one scan per checkout. Before each action it writes only the operation UUID to a separate file under `.local/first-scan/`. The directory is ignored by Git. Keep those files private. After the scan UUID exists, even the action-enabled command only reads its status. For a timeout, a missing receipt, a changed key or an unclear result, check Pinggio before doing anything else. Never delete the files or switch checkouts to retry.

### Follow the same operation from an assistant

| Step | MCP input |
| --- | --- |
| Check the original operation | `get_run` with `kind: "operation"` and `id` set to the saved UUID. Creating and scanning have different UUIDs. |
| Inspect a completed scan | `get_run` with `id` set to the receipt's `run_id`. Check `fresh` and the delivered post keys in `ids`. |
| Browse saved results | `list_matches` with `monitor` set to `monitor_id` and `platform` set to `Reddit`. Continue with `nextOffset` when present. |
| Read a post | `get_match` with `id` set to the saved post's `key`. A saved list can also contain previews and older results. |

## Check affordability without placing an order

```sh
node examples/quote.mjs
node examples/quote.mjs --low-balance
```

The second command shows a fictional 10-credit scan with 3 credits available. It prints the [Buy credits](https://pinggio.com/#usage) link without opening checkout. To check a real quote, build the SDK, [create a read-only key](https://pinggio.com/#integrations), then set `PINGGIO_WORKSPACE_KEY` privately. Use your own radar ID and platform.

```sh
node examples/quote.mjs --live --monitor YOUR_RADAR_UUID --platform Reddit
```

This reads one quote and one balance. It cannot submit a scan. If Pinggio rejects the key, check the active key in [API Keys & MCP](https://pinggio.com/#integrations), update your client's secret and reconnect. Rotation invalidates the previous key. The CSV script writes errors to stderr so they stay out of your export.

## Shortlist saved requests

```sh
node examples/brief.mjs
node examples/brief.mjs --monitor 7085fc01-5c27-4604-ad4f-b8d51b8694af
node examples/brief.mjs --platform "Hacker News"
```

[brief.mjs](brief.mjs) shows the three highest recorded scores, supporting text and available HTTPS source links. It quotes a saved evidence string only when that text appears in the body. It separately counts scored posts, previews and posts without scores. It also shows up to three other posts with their available links. A `previewOnly` flag takes precedence over a numeric placeholder. Use `--monitor 4ef62e68-dc28-46ae-81aa-f4bf607a8762 --platform Reddit` to see an empty result.

## Export a CSV

```sh
python3.11 --version
python3.11 examples/export_matches.py --platform Reddit
python3.11 examples/export_matches.py --with-status --monitor 4ef62e68-dc28-46ae-81aa-f4bf607a8762 > docs.csv
```

[export_matches.py](export_matches.py) writes platform, title, score, evidence and source URL. Add `--with-status` to append a `score_state` column with `scored`, `preview` or `unscored`. The sample **Documentation search** export includes a preview with a blank score. A zero stays numeric. The exporter prefixes formula-like fields with an apostrophe. Treat third-party text as untrusted when opening a spreadsheet.

## Inspect a scan with MCP

```sh
npm ci --ignore-scripts
npm run mcp:check
```

The [MCP example](../mcp/check.mjs) checks all eight reads. Ask a connected assistant to open `sample-run-1`, then look up the post keys from its `ids` field with `get_match`. The two posts illustrate a buyer request and a support question. See the [skills](../skills/README.md) for ready-to-use prompts.

## Read your own records

Install the [TypeScript](../sdk/typescript/README.md) or [Python](../sdk/python/README.md) client, set `PINGGIO_WORKSPACE_KEY` through a trusted secret manager and pass `--live` to the corresponding script. Use your workspace's own radar ids and platform names. Keep exports out of public folders, issue reports and source control.
