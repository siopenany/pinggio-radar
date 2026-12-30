"""All request paths are intercepted locally, including denied operations."""

import io
import json
import os
import subprocess
import sys
import unittest
from email.message import Message
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from uuid import uuid4

from pinggio_radar import Pinggio, PinggioError, PinggioKeyError, credit_guidance

ROOT = Path(__file__).resolve().parents[1]
QUOTE = json.loads((ROOT / "examples/workspace.json").read_text(encoding="utf8"))[
    "estimates"
][0]
KEYS = "https://pinggio.com/#integrations"
USAGE = "https://pinggio.com/#usage"
FAKE = "fixture-only-key"
SHORT = {
    "code": "insufficient_credits",
    "available_credits": 3,
    "required_credits": QUOTE["max_credits"],
    "message": FAKE,
    "url": "https://example.invalid/",
}


class Result(io.BytesIO):
    status = 200


def error(status, hint):
    headers = Message()
    headers["Retry-After"] = FAKE
    content = json.dumps({"error": FAKE, "guidance": hint}).encode()
    return HTTPError(
        "https://example.invalid/", status, FAKE, headers, io.BytesIO(content)
    )


class GuidanceTests(unittest.TestCase):
    def setUp(self):
        stub = patch("urllib.request.OpenerDirector.open", autospec=True)
        self.fetch = stub.start()
        self.addCleanup(stub.stop)
        self.client = Pinggio(FAKE, allow_actions=True)

    def test_setup_and_csv_export(self):
        for key, code in [("", "missing_key"), (FAKE + "\n", "invalid_key")]:
            with patch.dict(os.environ, PINGGIO_WORKSPACE_KEY=key):
                with self.assertRaises(PinggioKeyError) as ctx:
                    Pinggio.from_env()
                self.assertEqual(ctx.exception.guidance["code"], code)
                self.assertIn(KEYS, str(ctx.exception))
                self.assertNotIn(FAKE, str(ctx.exception))
        self.fetch.assert_not_called()
        p = subprocess.run(
            [sys.executable, str(ROOT / "examples/export_matches.py"), "--live"],
            check=False,
            env={"PYTHONPATH": str(ROOT / "sdk/python")},
            capture_output=True,
            text=True,
            timeout=10,
        )
        self.assertEqual(p.returncode, 1)
        self.assertEqual(p.stdout, "")
        self.assertIn(KEYS, p.stderr)
        self.assertIn("PINGGIO_WORKSPACE_KEY", p.stderr)
        self.assertNotIn("Traceback", p.stderr)

    def test_invalid_key_does_not_expose_response_or_replay(self):
        order = str(uuid4())
        self.fetch.side_effect = error(401, SHORT)
        with self.assertRaises(PinggioError) as ctx:
            self.client.run_scan(**QUOTE, confirm=True, idempotency_key=order)
        exc = ctx.exception
        self.assertEqual(exc.status, 401)
        self.assertEqual(exc.operation_id, order)
        self.assertEqual(exc.guidance["url"], KEYS)
        self.assertEqual(exc.guidance["code"], "invalid_key")
        self.assertIsNone(exc.retry_after)
        self.assertNotIn(FAKE, str(exc) + repr(vars(exc)))
        self.fetch.assert_called_once()

    def test_exact_confirmed_price_only(self):
        price = QUOTE["max_credits"]
        cases = [
            (400, SHORT, True),
            (402, SHORT, True),
            (400, None, False),
            (400, {**SHORT, "required_credits": price + 1}, False),
            (400, {**SHORT, "code": "daily_limit"}, False),
            (403, SHORT, False),
            (409, SHORT, False),
            (429, SHORT, False),
            (503, SHORT, False),
        ]
        for status, hint, expected in cases:
            self.fetch.side_effect = error(status, hint)
            order = str(uuid4())
            with self.assertRaises(PinggioError) as ctx:
                self.client.analyze_post(
                    id="post", max_credits=price, confirm=True, idempotency_key=order
                )
            exc = ctx.exception
            self.assertEqual(exc.operation_id, order)
            self.assertEqual(
                exc.guidance, credit_guidance(price, 3) if expected else None
            )
            self.assertEqual(USAGE in str(exc), expected)
            if status == 403:
                self.assertIn(KEYS, str(exc))
            self.assertNotIn(FAKE, str(exc) + repr(vars(exc)))
        self.assertEqual(self.fetch.call_count, len(cases))
        self.fetch.side_effect = error(402, SHORT)
        with self.assertRaises(PinggioError) as ctx:
            self.client.get_balance()
        self.assertIsNone(ctx.exception.guidance)

    def test_reject_unreliable_or_funded_balances(self):
        for args in [
            (10, 10),
            (0, 0),
            (1, 2),
            (False, 0),
            (10, True),
            (10, "1"),
            (10, -1),
            (10, float("nan")),
            (float("inf"), 0),
            (2.3, 0),
        ]:
            self.assertIsNone(credit_guidance(*args))
        self.assertEqual(credit_guidance(5.5, 0)["url"], USAGE)
        self.fetch.assert_not_called()

    def test_failed_scan_guidance_and_status_reads(self):
        key = str(uuid4())
        price = QUOTE["max_credits"]

        def response(status, credits):
            receipt = {
                "operation_id": key,
                "action": "run_scan",
                "status": status,
                "credits": credits,
                "guidance": SHORT,
            }
            return Result(json.dumps({"data": receipt}).encode())

        self.fetch.side_effect = [
            response("failed", 0),
            response("failed", 0),
            response("pending", 0),
            response("failed", price),
            response("complete", 0),
        ]
        result = self.client.run_scan(**QUOTE, confirm=True, idempotency_key=key)
        self.assertEqual(result["guidance"], credit_guidance(price, 3))
        self.assertEqual(result, self.client.get_operation(key))
        for _ in range(3):
            self.assertNotIn("guidance", self.client.get_operation(key))
        self.assertEqual(
            [call.args[1].get_method() for call in self.fetch.call_args_list],
            ["POST"] + ["GET"] * 4,
        )
