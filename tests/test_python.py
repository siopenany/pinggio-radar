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
from uuid import uuid4

from pinggio_radar import Pinggio, PinggioError, score_state

from examples.export_matches import export

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "examples/workspace.json").read_text(encoding="utf8"))
SPEC = json.loads((ROOT / "spec/openapi.json").read_text(encoding="utf8"))
FAKE = "offline-only-credential"
ORDER = "35182ca9-f982-46c3-b122-7e9107217f36"


class Reply(io.BytesIO):
    status = 200


class ClientTests(unittest.TestCase):
    def setUp(self):
        self.api = Pinggio(FAKE)
        stub = patch("urllib.request.OpenerDirector.open", autospec=True)
        self.fetch = stub.start()
        self.addCleanup(stub.stop)

    def test_previews_and_real_scores_in_lists_receipts_and_csv(self):
        preview = dict(DATA["matches"][-1], score=99, body="Original text")
        rows = [preview, dict(preview, score=0), DATA["matches"][3], {"title": "New"}]
        states = ["preview", "preview", "scored", "unscored"]
        self.assertEqual(list(map(score_state, rows)), states)
        for value in (None, True, "0", float("inf"), float("nan")):
            self.assertEqual(score_state({"score": value}), "unscored")
        receipt = {"operation_id": ORDER, "status": "complete", "match": preview}
        self.fetch.side_effect = [
            Reply(json.dumps({"data": item}).encode())
            for item in (rows, preview, receipt)
        ]
        result = self.api.list_matches()
        self.assertEqual(result[2]["score"], 0)
        self.assertEqual(result[3], rows[3])
        for row in (
            result[0],
            result[1],
            self.api.get_match(preview["key"]),
            self.api.get_operation(ORDER)["match"],
        ):
            self.assertNotIn("score", row)
            self.assertEqual(row["body"], preview["body"])
            self.assertEqual(row["url"], preview["url"])
        self.assertEqual(self.fetch.call_count, 3)
        stream = io.StringIO()
        export(rows, stream, with_status=True)
        table = list(csv.DictReader(io.StringIO(stream.getvalue())))
        self.assertEqual([r["score_state"] for r in table], states)
        self.assertEqual([r["score"] for r in table], ["", "", "0", ""])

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
            ("get_balance", self.api.get_balance, DATA["balance"], "balance"),
            (
                "estimate_scan",
                lambda: self.api.estimate_scan(
                    DATA["monitors"][0]["id"], "Hacker News"
                ),
                DATA["estimates"][1],
                "quotes?monitor_id="
                + DATA["monitors"][0]["id"]
                + "&platform=Hacker+News",
            ),
            (
                "get_operation",
                lambda: self.api.get_operation(ORDER),
                {"operation_id": ORDER, "status": "pending"},
                "operations/" + ORDER,
            ),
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

    def test_authorized_actions(self):
        api = Pinggio(FAKE, allow_actions=True)
        quote = DATA["estimates"][0]
        cases = [
            (
                "monitors",
                "create_radar",
                {"name": "Releases", "query": "团队更新", "platforms": ["Reddit"]},
            ),
            ("checks", "run_scan", {**quote, "confirm": True}),
            (
                "analyses",
                "analyze_post",
                {"id": DATA["matches"][-1]["key"], "max_credits": 8, "confirm": True},
            ),
            (
                "replies",
                "draft_reply",
                {
                    "id": DATA["matches"][0]["key"],
                    "max_credits": 5,
                    "confirm": True,
                    "tone": "Technical",
                    "length": "Short",
                },
            ),
        ]
        for path, method, args in cases:
            with self.subTest(path=path):
                order_id = str(uuid4())
                self.fetch.reset_mock()
                with self.assertRaisesRegex(ValueError, "disabled"):
                    getattr(self.api, method)(**args, idempotency_key=order_id)
                with self.assertRaisesRegex(ValueError, "UUID"):
                    getattr(api, method)(**args, idempotency_key="not-a-uuid")
                if path != "monitors":
                    for extras in [
                        {"confirm": False},
                        {"confirm": 1},
                        {"max_credits": None},
                        {"max_credits": -1},
                        {"max_credits": 100001},
                        {"max_credits": 0.25},
                        {"max_credits": float("nan")},
                        {"max_credits": "5"},
                    ]:
                        with self.assertRaisesRegex(ValueError, "Confirm"):
                            getattr(api, method)(
                                **{**args, **extras}, idempotency_key=order_id
                            )
                self.fetch.assert_not_called()
                result = {
                    "operation_id": order_id,
                    "action": method,
                    "status": "pending",
                }
                self.fetch.return_value = Reply(json.dumps({"data": result}).encode())
                self.fetch.return_value.status = 202
                self.assertEqual(
                    getattr(api, method)(**args, idempotency_key=order_id), result
                )
                self.fetch.assert_called_once()
                _, req = self.fetch.call_args.args
                self.assertEqual(req.full_url, "https://pinggio.com/v1/" + path)
                self.assertEqual(req.get_header("Idempotency-key"), order_id)
                self.assertEqual(req.get_method(), "POST")
                self.assertEqual(req.get_header("Authorization"), "Bearer " + FAKE)
                self.assertNotIn("Authorization", req.headers)
                self.assertEqual(
                    json.loads(req.data),
                    {
                        **args,
                        **(
                            {"goal": "Find buyers", "exclude": "", "language": "Any"}
                            if path == "monitors"
                            else {}
                        ),
                    },
                )

    def test_action_outcome_unknown(self):
        with self.assertRaises(TypeError):
            Pinggio(FAKE, allow_actions="false")
        with patch.dict(os.environ, PINGGIO_WORKSPACE_KEY=FAKE):
            api = Pinggio.from_env(allow_actions=True)
            self.assertTrue(api.actions_enabled)
            self.assertFalse(Pinggio.from_env().actions_enabled)
        for error in [
            TimeoutError(FAKE),
            HTTPError("https://pinggio.com", 503, FAKE, Message(), None),
            Reply(b"invalid"),
        ]:
            self.fetch.reset_mock()
            self.fetch.side_effect = [error]
            with self.assertRaises(PinggioError) as exc:
                api.run_scan(
                    **DATA["estimates"][0], confirm=True, idempotency_key=ORDER
                )
            self.assertEqual(exc.exception.operation_id, ORDER)
            self.assertNotIn(FAKE, str(exc.exception))
            self.fetch.assert_called_once()
        self.fetch.side_effect = None
        self.fetch.return_value = Reply(
            json.dumps({"data": {"operation_id": ORDER, "status": "complete"}}).encode()
        )
        self.assertEqual(api.get_operation(ORDER)["status"], "complete")
        self.assertEqual(self.fetch.call_args.args[1].get_method(), "GET")

    def test_swapped_receipt_never_resubmits(self):
        api = Pinggio(FAKE, allow_actions=True)
        self.fetch.side_effect = [
            Reply(json.dumps({"data": data}).encode())
            for data in [
                {"operation_id": ORDER, "action": "draft_reply", "status": "complete"},
                {
                    "operation_id": str(uuid4()),
                    "action": "run_scan",
                    "status": "pending",
                },
            ]
        ]
        with self.assertRaises(PinggioError) as mismatch:
            api.run_scan(**DATA["estimates"][0], confirm=True, idempotency_key=ORDER)
        self.assertEqual(mismatch.exception.operation_id, ORDER)
        with self.assertRaises(PinggioError) as mismatch:
            api.get_operation(ORDER.upper())
        self.assertEqual(mismatch.exception.operation_id, ORDER)
        self.assertEqual(
            [c.args[1].get_method() for c in self.fetch.call_args_list],
            ["POST", "GET"],
        )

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
