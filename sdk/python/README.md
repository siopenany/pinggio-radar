# Pinggio Radar for Python

Read saved posts, scores, source links, scan records and credit usage from [Pinggio](https://pinggio.com/developers/api). The SDK uses the Python 3.11+ standard library and includes type information.

## Install from source

Run these commands from the root of your [Pinggio Radar checkout](https://github.com/siopenany/pinggio-radar). The package is distributed here as source.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install ./sdk/python
```

On Windows, use `.venv\Scripts\python.exe`. You can run `python3 examples/export_matches.py` without installing anything to see fictional records first.

## Read saved results

Set `PINGGIO_WORKSPACE_KEY` through your local secret manager. Obtain a read-only key in [API Keys & MCP](https://pinggio.com/#integrations). Keep keys out of scripts and terminal history.

```python
from pinggio_radar import Pinggio, PinggioError

client = Pinggio.from_env(timeout=30)
try:
    posts = client.list_matches(platform="Reddit")
    scored = [p for p in posts if "score" in p]
    print(f"{len(scored)} of {len(posts)} posts have a score")
except PinggioError as error:
    print("Workspace read failed", error.status)
```

The methods return the value of `data` in the [REST response](https://pinggio.com/openapi.json). Lists are ordinary Python lists and records are typed dictionaries. Keep unknown values separate from a recorded score of zero.

| Method | Returns |
| --- | --- |
| `list_monitors()` | Radars and platform schedules |
| `list_matches(monitor=…, platform=…)` | Saved posts with optional filters |
| `get_match(key)` | One saved post and any available evidence |
| `get_insights()` | Themes, alternatives and pain points |
| `list_runs()` | Recorded scans |
| `get_run(run_id)` | One recorded scan and its cost |
| `get_usage()` | Available credits, holds and ledger |

Use the radar's `id` as `monitor` and the post's `key` as the argument to `get_match`. Pass identifiers unchanged. The SDK encodes them once.

For a key supplied at runtime use `Pinggio(workspace_key, timeout=30)`. The timeout is in seconds for blocking network operations. There are no automatic retries or redirects. `PinggioError.status` and `.retry_after` are present when available. Configuration errors raise `ValueError`.

The client only reads stored data. The [CSV example](https://github.com/siopenany/pinggio-radar/blob/main/examples/export_matches.py) demonstrates filtering and spreadsheet-safe text handling. Review private exports before sharing.
