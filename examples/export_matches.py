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


def export(rows, stream):
    writer = csv.writer(stream, lineterminator="\n")
    writer.writerow(COLUMNS)
    for row in rows:
        writer.writerow(
            cell(source(row.get(key)) if key == "url" else row.get(key))
            for key in COLUMNS
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--live",
        action="store_true",
        help="Read saved posts using PINGGIO_WORKSPACE_KEY",
    )
    parser.add_argument("--platform")
    parser.add_argument("--monitor")
    args = parser.parse_args()
    if args.live:
        try:
            from pinggio_radar import Pinggio, PinggioError
        except ImportError:
            parser.exit(
                1,
                "Install the Python SDK before using --live.\n"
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
        data = json.loads(
            Path(__file__).with_name("workspace.json").read_text(encoding="utf-8")
        )
        rows = [
            r
            for r in data["matches"]
            if (args.platform is None or r["platform"] == args.platform)
            and (args.monitor is None or r["monitor"] == args.monitor)
        ]
    export(rows, sys.stdout)


if __name__ == "__main__":
    main()
