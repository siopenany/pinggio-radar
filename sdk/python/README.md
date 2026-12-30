# Pinggio Radar for Python

Read saved posts, scores, source links, scan records and credit usage from [Pinggio](https://pinggio.com/developers/api). The SDK uses the Python 3.11+ standard library and includes type information.

## Install from source

Run these commands from the root of your [Pinggio Radar checkout](https://github.com/siopenany/pinggio-radar). The package is distributed here as source.

```sh
python3.11 --version
python3.11 -m venv .venv
.venv/bin/python -m pip install ./sdk/python
```

Use the installed interpreter name for Python 3.11 or newer. On Windows, use `.venv\Scripts\python.exe`. You can run `python3.11 examples/export_matches.py --with-status` without installing anything to see fictional records first.

## Read saved results

Choose permissions in [API Keys & MCP](https://pinggio.com/#integrations) before creating your key. Leave both options off for reads. To save a radar and run a scan, select **Allow Radar actions through REST and MCP** and set a daily credit limit. REST-only scan access cannot save a radar. Set `PINGGIO_WORKSPACE_KEY` through your local secret manager. Keep keys out of scripts and terminal history.

Each workspace supports one active key. Check outstanding operations with the issuing key before rotating. The old key stops working immediately. Reconnect clients after updating their secrets.

```python
from pinggio_radar import Pinggio, PinggioError, PinggioKeyError, score_state

try:
    client = Pinggio.from_env(timeout=30)
    posts = client.list_matches(platform="Reddit")
    states = [score_state(p) for p in posts]
    for state in ("scored", "preview", "unscored"):
        print(state, states.count(state))
except (PinggioError, PinggioKeyError) as error:
    print(str(error))
```

The methods return the value of `data` in the [REST response](https://pinggio.com/openapi.json). Lists are ordinary Python lists and records are typed dictionaries. `score_state(post)` returns `"preview"` whenever `previewOnly` is true, `"scored"` for a finite number including zero, and `"unscored"` otherwise. Lists, details and analysis receipts omit placeholder scores and retain available text, evidence and links.

### Help the user continue

Check `error.guidance` or a failed scan's `receipt.get("guidance")`. Use its `message` and `url` in your app. The SDK builds both locally. A missing key points to [Create key](https://pinggio.com/#integrations). A rejected, expired or revoked key points to the same page to check the active key, update `PINGGIO_WORKSPACE_KEY` and reconnect.

For `insufficient_credits`, show `required_credits` and `available_credits` alongside [Buy credits](https://pinggio.com/#usage). For a read-only preview, call `credit_guidance(quote["max_credits"], balance["available"])`. It returns `None` without a shortfall. A spending limit, permission denial or timeout is not a funding request. Top-ups do not grant approval to submit an action.

| Method | Returns |
| --- | --- |
| `list_monitors()` | Radars and platform schedules |
| `list_matches(monitor=…, platform=…)` | Saved posts with optional filters |
| `get_match(key)` | One saved post and any available evidence |
| `get_insights()` | Themes, alternatives and pain points |
| `list_runs()` | Recorded scans |
| `get_run(run_id)` | One recorded scan and its cost |
| `get_usage()` | Available credits, holds and ledger |
| `get_balance()` | Available credits, holds and AI prices |
| `estimate_scan(monitor_id, platform)` | One exact scan quote |
| `get_operation(saved_id)` | The issuing key's action receipt |

Use the radar's `id` as `monitor` and the post's `key` as the argument to `get_match`. Pass identifiers unchanged. The SDK encodes them once.

For a key supplied at runtime use `Pinggio(workspace_key, timeout=30)`. The timeout is in seconds for blocking network operations. There are no automatic retries or redirects. `PinggioError.status` and `.retry_after` are present when available. Configuration errors raise `ValueError`.

## Quote without spending

`get_balance()` returns spendable `available`, `held` and current AI prices under `prices["analyze_post"]` and `prices["draft_reply"]`. Use `estimate_scan(radar["id"], platform)` to quote one saved radar and platform. Quoting holds no credits. A `None` price means there is no usable quote.

## Optional Radar actions

The Python client requires separate opt-in with `allow_actions=True`. This option grants no server permissions. For an empty workspace, try the [guided first scan](https://github.com/siopenany/pinggio-radar/blob/main/examples/README.md) in the checkout or implement your own flow below.

| Method | Keyword arguments besides `idempotency_key` | Effect |
| --- | --- | --- |
| `create_radar` | `name`, `query`, `platforms`, optional `goal`, `exclude`, `language` | Save a paused radar for free. Read `monitor_id` from the receipt. |
| `run_scan` | Unpack the full quote and pass `confirm=True` | Check one platform once without scheduling repeats. |
| `analyze_post` | `id=post["key"]`, exact `max_credits`, `confirm=True` | Analyze saved text or reuse an existing analysis for free. |
| `draft_reply` | Same approval fields at the draft price, optional `tone` and `length` | Generate a private draft without posting or overwriting a saved draft. |

These functions are examples only. Your app obtains user approval and saves a fresh `str(uuid.uuid4())` for each new intent before submission. Keep the quote with the saved UUID. A radar and its scan are two different actions.

```python
from collections.abc import Callable
from pinggio_radar import Operation, Pinggio, ScanQuote


def save_paused(saved_id: str) -> Operation:
    return Pinggio.from_env(allow_actions=True).create_radar(
        idempotency_key=saved_id,
        name="Changelog buyers",
        query="looking for a changelog tool",
        platforms=["Reddit"],
    )


def scan_once(
    saved_id: str, quote: ScanQuote, ask_user: Callable[[ScanQuote], bool]
) -> Operation | None:
    snapshot = quote.copy()
    if snapshot["max_credits"] is None or ask_user(snapshot.copy()) is not True:
        return None
    return Pinggio.from_env(allow_actions=True).run_scan(
        **snapshot, idempotency_key=saved_id, confirm=True
    )
```

## Read the original receipt

Use `get_operation(saved_id)` with the issuing key. A completed scan supplies `run_id` for `get_run`. Completed AI work can return `match` or `draft`. Look for `credits` on the receipt for the actual debit.

After an uncertain submit, `PinggioError.operation_id` retains the UUID. Read the same operation while `pending` and respect `retry_after` when rate-limited. If the result is missing, in `review`, `failed`, `expired` or conflicting, inspect the workspace. Never create a second order to check the first.

Use `get_run(run_id)` to read the scan's `fresh` and `ids`. Use `list_matches(monitor=monitor_id, platform=platform)` to browse saved posts and `get_match(post["key"])` for a specific record. Match keys to `ids` when reporting on a single scan. The saved list can also contain earlier results and previews.

The [CSV example](https://github.com/siopenany/pinggio-radar/blob/main/examples/export_matches.py) demonstrates filtering and spreadsheet-safe text handling. Review private exports before sharing.
