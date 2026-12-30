"""Export a workspace snapshot as CSV. All data stays local unless --live is used."""

import argparse
import csv
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

COLUMNS = ("platform", "title", "score", "evidence", "url")


def cell(value: object) -> str:
    """Quote spreadsheet formulas, including ones preceded by whitespace."""
    if value is None:
        return ""
    text = (
        str(value)
        .replace("\x00", "")
        .replace("\r", " ")
        .replace("\n", " ")
        .replace("\t", " ")
    )
    if re.sub(r"^[\s\ufeff]*", "", text).startswith(
        ("=", "+", "-", "@", "＝", "＋", "－", "＠")
    ):
        return "'" + text
    return text


def source(value: object) -> str:
    raw = str(value or "")
    try:
        parsed = urlsplit(raw)
        if (
            parsed.scheme == "https"
            and parsed.hostname
            and parsed.username is None
            and parsed.password is None
        ):
            return raw
    except ValueError:
        pass
    return ""


def export(rows, stream, *, with_status=False):
    from pinggio_radar import score_state

    writer = csv.writer(stream, lineterminator="\n")
    writer.writerow((*COLUMNS, "score_state") if with_status else COLUMNS)
    for row in rows:
        status = score_state(row)
        score = row.get("score") if status == "scored" else None
        fields = [
            cell(row.get("platform")),
            cell(row.get("title")),
            cell(score),
            cell(row.get("evidence")),
            cell(source(row.get("url"))),
        ]
        if with_status:
            fields.append(status)
        writer.writerow(fields)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--live",
        action="store_true",
        help="Read saved posts using PINGGIO_WORKSPACE_KEY",
    )
    parser.add_argument("--platform")
    parser.add_argument("--monitor")
    parser.add_argument("--with-status", action="store_true", help="Append score_state")
    args = parser.parse_args()
    if sys.version_info < (3, 11):
        parser.exit(1, "Use Python 3.11 or newer, for example python3.11.\n")
    if args.live:
        try:
            from pinggio_radar import Pinggio, PinggioError, score_state  # noqa: F401
        except ImportError:
            parser.exit(
                1,
                "Install or update the Python SDK from ./sdk/python before using --live.\n"
                "Create a Pinggio API key at https://pinggio.com/#integrations\n"
                "Set PINGGIO_WORKSPACE_KEY privately in your client.\n",
            )
        try:
            rows = Pinggio.from_env().list_matches(
                platform=args.platform, monitor=args.monitor
            )
        except (PinggioError, ValueError) as error:
            parser.exit(1, f"{error}\n")
    else:
        # The checkout includes the pure Python SDK. No pip install or key is required.
        sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sdk/python"))
        data = json.loads(
            Path(__file__).with_name("workspace.json").read_text(encoding="utf-8")
        )
        rows = [
            r
            for r in data["matches"]
            if (args.platform is None or r["platform"] == args.platform)
            and (args.monitor is None or r["monitor"] == args.monitor)
        ]
    export(rows, sys.stdout, with_status=args.with_status)


if __name__ == "__main__":
    main()
