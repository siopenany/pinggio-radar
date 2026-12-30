"""Run in an isolated environment with 'python -m unittest discover -s tests'."""

import csv
import io
import json
import os
import unittest
from email.message import Message
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from pinggio_radar import Pinggio, PinggioError

from examples.export_matches import export

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "examples/workspace.json").read_text(encoding="utf8"))
SPEC = json.loads((ROOT / "spec/openapi.json").read_text(encoding="utf8"))
FAKE = "offline-only-credential"


class Reply(io.BytesIO):
    status = 200


class ClientTests(unittest.TestCase):
    def setUp(self):
        self.api = Pinggio(FAKE)
        stub = patch("urllib.request.OpenerDirector.open", autospec=True)
        self.fetch = stub.start()
        self.addCleanup(stub.stop)

    def test_public_gets(self):
        cases = [
            ("list_monitors", self.api.list_monitors, DATA["monitors"], "monitors"),
            (
                "list_matches",
                lambda: self.api.list_matches(monitor="R & D", platform="Hacker News"),
                DATA["matches"],
                "matches?monitor=R+%26+D&platform=Hacker+News",
            ),
            (
                "get_match",
                lambda: self.api.get_match("a/文?#%"),
                DATA["matches"][0],
                "matches/a%2F%E6%96%87%3F%23%25",
            ),
            ("get_insights", self.api.get_insights, DATA["insights"], "insights"),
            ("list_runs", self.api.list_runs, DATA["runs"], "runs"),
            ("get_run", lambda: self.api.get_run("r/2"), DATA["runs"][0], "runs/r%2F2"),
            ("get_usage", self.api.get_usage, DATA["usage"], "usage"),
        ]
        documented = {x["get"]["operationId"] for x in SPEC["paths"].values()}
        self.assertEqual(documented, {x[0] for x in cases})
        for name, fn, record, suffix in cases:
            with self.subTest(name=name):
                self.fetch.return_value = Reply(json.dumps({"data": record}).encode())
                self.assertEqual(fn(), record)
                opener, request = self.fetch.call_args.args
                self.assertEqual(request.full_url, "https://pinggio.com/v1/" + suffix)
                self.assertEqual(request.get_method(), "GET")
                self.assertEqual(request.get_header("Authorization"), "Bearer " + FAKE)
                self.assertNotIn("Authorization", request.headers)
                self.assertIsNone(request.data)
                self.assertEqual(self.fetch.call_args.kwargs["timeout"], 30)
                redirect = next(
                    h for h in opener.handlers if hasattr(h, "redirect_request")
                )
                self.assertIsNone(
                    redirect.redirect_request(
                        request, None, 302, "", {}, "https://other.example"
                    )
                )
        self.assertEqual(self.fetch.call_count, len(cases))

    def test_keys_and_ids(self):
        self.assertNotIn(FAKE, repr(self.api))
        for bad in ["", " ", "bad key", "key\n", None]:
            with self.assertRaises(ValueError):
                Pinggio(bad)
        for bad in ["", " ", ".", ".."]:
            with self.assertRaises(ValueError):
                self.api.get_match(bad)
        for bad_timeout in [0, -1, float("nan"), float("inf"), True]:
            with self.assertRaises(ValueError):
                Pinggio(FAKE, timeout=bad_timeout)
        self.fetch.assert_not_called()

    def test_environment(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(ValueError, "PINGGIO_WORKSPACE_KEY"):
                Pinggio.from_env()
            os.environ["PINGGIO_WORKSPACE_KEY"] = FAKE
            self.assertIsInstance(Pinggio.from_env(), Pinggio)

    def test_empty_and_unscored(self):
        self.fetch.return_value = Reply(b'{"data":[]}')
        self.assertEqual(self.api.list_matches(), [])
        self.fetch.return_value = Reply(
            json.dumps({"data": DATA["matches"][-2:]}).encode()
        )
        zero, preview = self.api.list_matches()
        self.assertEqual(zero["score"], 0)
        self.assertNotIn("score", preview)
        self.assertEqual(self.fetch.call_count, 2)

    def test_http_status_without_body_or_automatic_retry(self):
        headers = Message()
        headers["Retry-After"] = "45"
        codes = [302, 401, 403, 404, 429, 503]
        for status in codes:
            with self.subTest(status=status):
                self.fetch.side_effect = HTTPError(
                    "https://pinggio.com/v1/usage",
                    status,
                    FAKE,
                    headers,
                    io.BytesIO(FAKE.encode()),
                )
                with self.assertRaises(PinggioError) as err:
                    self.api.get_usage()
                self.assertEqual(err.exception.status, status)
                self.assertEqual(err.exception.retry_after, "45")
                self.assertNotIn(FAKE, str(err.exception))
        self.assertEqual(self.fetch.call_count, len(codes))

    def test_network_and_json_errors_are_sanitized(self):
        for problem in [
            ValueError(FAKE),
            URLError(FAKE),
            TimeoutError(FAKE),
            URLError(TimeoutError(FAKE)),
        ]:
            self.fetch.side_effect = problem
            with self.assertRaises(PinggioError) as err:
                self.api.list_runs()
            self.assertNotIn(FAKE, str(err.exception))
        self.fetch.side_effect = None
        for body in [FAKE.encode(), b"[]", b"{}", b'{"data":null}', b'{"data":{}}']:
            self.fetch.return_value = Reply(body)
            with self.assertRaises(PinggioError) as err:
                self.api.list_monitors()
            self.assertNotIn(FAKE, str(err.exception))


class ExportTests(unittest.TestCase):
    def test_csv_handles_original_text_and_missing_scores(self):
        dest = io.StringIO()
        export(
            [{"title": '逗号, and quotes "', "score": 0, "evidence": "a\nb"}, {}], dest
        )
        headers, zero, empty = list(csv.reader(io.StringIO(dest.getvalue())))
        self.assertEqual(headers, ["platform", "title", "score", "evidence", "url"])
        self.assertEqual(zero, ["", '逗号, and quotes "', "0", "a b", ""])
        self.assertEqual(empty, [""] * 5)

    def test_csv_quotes_formula_prefixes_and_omits_unsafe_links(self):
        risky = ["=1+1", " +2", "-3", "\t@abc", "\ufeff=1", "＝2", "\u2003\ufeff  @sum"]
        dest = io.StringIO()
        export([{"title": text, "url": "file:///example"} for text in risky], dest)
        rows = list(csv.reader(io.StringIO(dest.getvalue())))[1:]
        self.assertEqual(len(rows), len(risky))
        for row in rows:
            self.assertTrue(row[1].startswith("'"))
            self.assertEqual(row[-1], "")


if __name__ == "__main__":
    unittest.main()
