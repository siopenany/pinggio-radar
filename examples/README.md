# Examples

Run these commands from the repository root. The scripts default to [workspace.json](workspace.json) even if a workspace key exists. Example posts, scores and costs are fictional.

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

[brief.mjs](brief.mjs) shows the three highest recorded scores, supporting text and available HTTPS source links. It quotes a saved evidence string only when that text appears in the body. Missing scores are counted separately. Use `--monitor 4ef62e68-dc28-46ae-81aa-f4bf607a8762 --platform Reddit` to see an empty result.

## Export a CSV

```sh
python3 examples/export_matches.py --platform Reddit
python3 examples/export_matches.py --monitor 4ef62e68-dc28-46ae-81aa-f4bf607a8762 > docs.csv
```

[export_matches.py](export_matches.py) writes platform, title, score, evidence and source URL. The sample **Documentation search** export includes a preview with a blank score. A zero stays numeric. The exporter prefixes formula-like fields with an apostrophe. Treat third-party text as untrusted when opening a spreadsheet.

## Inspect a scan with MCP

```sh
npm ci --ignore-scripts
npm run mcp:check
```

The [MCP example](../mcp/check.mjs) checks all eight reads. Ask a connected assistant to open `sample-run-1`, then look up the post keys from its `ids` field with `get_match`. The two posts illustrate a buyer request and a support question. See the [skills](../skills/README.md) for ready-to-use prompts.

## Read your own records

Install the [TypeScript](../sdk/typescript/README.md) or [Python](../sdk/python/README.md) client, set `PINGGIO_WORKSPACE_KEY` through a trusted secret manager and pass `--live` to the corresponding script. Use your workspace's own radar ids and platform names. Keep exports out of public folders, issue reports and source control.
