"""A Pinggio client using the Python standard library. Read-only by default."""

import json
import math
import os
import re
from collections.abc import Mapping
from http.client import HTTPException
from typing import Literal, NotRequired, Self, TypedDict, cast
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .guidance import (
    Guidance,
    PinggioKeyError,
    credit_guidance,
    key_guidance,
    shortfall,
)

__all__ = [
    "Balance",
    "Guidance",
    "Insights",
    "Match",
    "Operation",
    "Pinggio",
    "PinggioError",
    "PinggioKeyError",
    "Prices",
    "Radar",
    "Run",
    "ScanQuote",
    "Usage",
    "credit_guidance",
    "score_state",
]


class Source(TypedDict):
    platform: str
    enabled: NotRequired[bool]


class Radar(TypedDict):
    id: str
    name: str
    sources: list[Source]
    goal: NotRequired[str]
    query: NotRequired[str]
    version: NotRequired[int]


class Match(TypedDict):
    key: str
    monitor: str
    platform: str
    title: NotRequired[str]
    body: NotRequired[str]
    url: NotRequired[str]
    decision: NotRequired[str]
    reason: NotRequired[str]
    evidence: NotRequired[str]
    score: NotRequired[float]
    previewOnly: NotRequired[bool]


def score_state(post: Mapping[str, object]) -> Literal["preview", "scored", "unscored"]:
    """Preview flags take priority over placeholders. A completed zero is a score."""
    if post.get("previewOnly") is True:
        return "preview"
    value = post.get("score")
    if type(value) is int or isinstance(value, float) and math.isfinite(value):
        return "scored"
    return "unscored"


def _clean_match(post: Match) -> Match:
    if isinstance(post, dict) and score_state(post) != "scored":
        post.pop("score", None)
    return post


class Run(TypedDict):
    id: str
    platform: str
    status: Literal["complete", "failed", "paused"]
    cost: float
    monitor: NotRequired[str]
    at: NotRequired[int]
    ids: NotRequired[list[str]]
    fresh: NotRequired[int]


class LedgerEntry(TypedDict):
    at: int
    item: str
    amount: float
    reference: NotRequired[str]


class Usage(TypedDict):
    available: float
    held: float
    creditsPerDollar: float
    ledger: list[LedgerEntry]
    dailyCap: NotRequired[float]
    monthlyCap: NotRequired[float]
    signupCredits: NotRequired[float]


class Prices(TypedDict):
    analyze_post: float
    draft_reply: float


class Balance(TypedDict):
    available: float
    held: float
    prices: Prices


class ScanQuote(TypedDict):
    monitor_id: str
    platform: str
    version: int
    fund: Literal["free", "paid", "local"]
    max_credits: float | None


class Operation(TypedDict):
    operation_id: str
    action: Literal["create_radar", "run_scan", "analyze_post", "draft_reply"]
    status: Literal["pending", "complete", "failed", "review", "expired"]
    credits: NotRequired[float]
    monitor_id: NotRequired[str]
    run_id: NotRequired[str]
    post_key: NotRequired[str]
    draft: NotRequired[str]
    reused: NotRequired[bool]
    match: NotRequired[Match]
    guidance: NotRequired[Guidance]


def _clean_receipt(receipt: Operation, approved: object = None) -> Operation:
    if "match" in receipt:
        _clean_match(receipt["match"])
    raw = receipt.pop("guidance", None)
    if (
        receipt.get("status") == "failed"
        and receipt.get("action") == "run_scan"
        and receipt.get("credits") == 0
        and not isinstance(receipt.get("credits"), bool)
    ):
        hint = shortfall(raw, approved)
        if hint:
            receipt["guidance"] = hint
    return receipt


class Insights(TypedDict):
    total: int
    themes: list[object]
    migrations: list[object]
    painPoints: list[object]
    platforms: NotRequired[list[object]]
    contacted: NotRequired[int]
    won: NotRequired[int]


class PinggioError(Exception):
    """A workspace request failed. Messages omit request headers and response bodies."""

    def __init__(
        self,
        message: str,
        status: int | None = None,
        retry_after: str | None = None,
        operation_id: str | None = None,
        guidance: Guidance | None = None,
    ):
        super().__init__(message)
        self.status = status
        self.retry_after = retry_after
        self.operation_id = operation_id
        self.guidance = guidance


class _NoRedirect(HTTPRedirectHandler):
    # Returning None lets urllib raise HTTPError without following Location.
    def redirect_request(self, *args: object, **kwargs: object) -> None:
        return None


def _field(value: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Expected a nonempty string")
    return value


def _segment(value: str) -> str:
    if value in (".", ".."):
        raise ValueError("Invalid identifier")
    return quote(_field(value), safe="")


def _uuid(value: str) -> str:
    if not isinstance(value, str) or not re.fullmatch(
        r"[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",
        value,
        re.IGNORECASE,
    ):
        raise ValueError("A saved UUID is required")
    return value.lower()


class Pinggio:
    """Read by default. Radar actions require explicit opt-in. Timeout is in seconds."""

    __slots__ = ("__allow_actions", "__key", "__opener", "__timeout")

    def __init__(
        self, workspace_key: str, *, timeout: float = 30, allow_actions: bool = False
    ):
        if not workspace_key:
            raise PinggioKeyError("missing_key")
        if not isinstance(workspace_key, str) or not re.fullmatch(
            r"[\x21-\x7e]+", workspace_key
        ):
            raise PinggioKeyError("invalid_key")
        if isinstance(timeout, bool) or not math.isfinite(timeout) or timeout <= 0:
            raise ValueError("timeout must be a positive number")
        if not isinstance(allow_actions, bool):
            raise TypeError("allow_actions must be a boolean")
        self.__allow_actions = allow_actions
        self.__key = workspace_key
        self.__timeout = timeout
        self.__opener = build_opener(_NoRedirect())

    @classmethod
    def from_env(cls, *, timeout: float = 30, allow_actions: bool = False) -> Self:
        key = os.environ.get("PINGGIO_WORKSPACE_KEY", "")
        return cls(key, timeout=timeout, allow_actions=allow_actions)

    def list_monitors(self) -> list[Radar]:
        return cast(list[Radar], self.__request("monitors", many=True))

    def list_matches(
        self, *, monitor: str | None = None, platform: str | None = None
    ) -> list[Match]:
        values = {"monitor": monitor, "platform": platform}
        query = urlencode({k: _field(v) for k, v in values.items() if v is not None})
        path = "matches" + ("?" + query if query else "")
        rows = cast(list[Match], self.__request(path, many=True))
        for row in rows:
            _clean_match(row)
        return rows

    def get_match(self, key: str) -> Match:
        return _clean_match(cast(Match, self.__request("matches/" + _segment(key))))

    def get_insights(self) -> Insights:
        return cast(Insights, self.__request("insights"))

    def list_runs(self) -> list[Run]:
        return cast(list[Run], self.__request("runs", many=True))

    def get_run(self, run_id: str) -> Run:
        return cast(Run, self.__request("runs/" + _segment(run_id)))

    def get_usage(self) -> Usage:
        return cast(Usage, self.__request("usage"))

    @property
    def actions_enabled(self) -> bool:
        return self.__allow_actions

    def get_balance(self) -> Balance:
        return cast(Balance, self.__request("balance"))

    def estimate_scan(self, monitor_id: str, platform: str) -> ScanQuote:
        query = urlencode(
            {"monitor_id": _uuid(monitor_id), "platform": _field(platform)}
        )
        return cast(ScanQuote, self.__request("quotes?" + query))

    def get_operation(self, operation_id: str) -> Operation:
        saved = _uuid(operation_id)
        result = cast(Operation, self.__request("operations/" + saved))
        if result.get("operation_id") != saved or not result.get("status"):
            raise PinggioError("Unexpected Pinggio receipt", operation_id=saved)
        return _clean_receipt(result)

    def create_radar(
        self,
        *,
        name: str,
        query: str,
        platforms: list[str],
        idempotency_key: str,
        goal: str = "Find buyers",
        exclude: str = "",
        language: str = "Any",
    ) -> Operation:
        """Save a paused radar with no initial scan or schedule."""
        return self.__submit(
            "monitors",
            idempotency_key,
            {
                "name": name,
                "query": query,
                "platforms": platforms,
                "goal": goal,
                "exclude": exclude,
                "language": language,
            },
        )

    def run_scan(
        self,
        *,
        monitor_id: str,
        platform: str,
        version: int,
        fund: str,
        max_credits: float | None,
        confirm: Literal[True],
        idempotency_key: str,
    ) -> Operation:
        """Submit one approved quote. Poll get_operation with the original UUID."""
        return self.__submit(
            "checks",
            idempotency_key,
            {
                "monitor_id": monitor_id,
                "platform": platform,
                "version": version,
                "fund": fund,
                "max_credits": max_credits,
                "confirm": confirm,
            },
        )

    def analyze_post(
        self,
        *,
        id: str,
        max_credits: float,
        confirm: Literal[True],
        idempotency_key: str,
    ) -> Operation:
        return self.__submit(
            "analyses",
            idempotency_key,
            {"id": id, "max_credits": max_credits, "confirm": confirm},
        )

    def draft_reply(
        self,
        *,
        id: str,
        max_credits: float,
        confirm: Literal[True],
        idempotency_key: str,
        tone: str = "Friendly",
        length: str = "Medium",
    ) -> Operation:
        """Request a private draft. Never publishes a reply."""
        return self.__submit(
            "replies",
            idempotency_key,
            {
                "id": id,
                "max_credits": max_credits,
                "confirm": confirm,
                "tone": tone,
                "length": length,
            },
        )

    def __submit(
        self, path: str, operation_id: str, body: dict[str, object]
    ) -> Operation:
        if not self.__allow_actions:
            raise ValueError(
                "Radar actions disabled. Check Allow Radar actions through REST and MCP "
                "at https://pinggio.com/#integrations and opt in with allow_actions=True."
            )
        operation_id = _uuid(operation_id)
        if path != "monitors":
            price = body.get("max_credits")
            if (
                body.get("confirm") is not True
                or isinstance(price, bool)
                or not isinstance(price, (float, int))
                or not 0 <= price <= 100000
                or not float(price * 2).is_integer()
            ):
                raise ValueError("Confirm the exact credit amount before submitting.")
        try:
            result = cast(
                Operation, self.__request(path, operation_id=operation_id, body=body)
            )
            expected = {
                "monitors": "create_radar",
                "checks": "run_scan",
                "analyses": "analyze_post",
                "replies": "draft_reply",
            }[path]
            if (
                result.get("operation_id") != operation_id
                or result.get("action") != expected
                or not result.get("status")
            ):
                raise PinggioError("Unexpected Pinggio receipt")
            return _clean_receipt(result, body.get("max_credits"))
        except PinggioError as exc:
            message = str(exc)
            if not exc.guidance or exc.guidance["code"] != "insufficient_credits":
                message += "\nCheck the original operation ID before taking any further action."
            raise PinggioError(
                message,
                exc.status,
                exc.retry_after,
                operation_id,
                exc.guidance,
            ) from None

    def __request(
        self,
        path: str,
        *,
        many: bool = False,
        operation_id: str | None = None,
        body: dict[str, object] | None = None,
    ) -> object:
        request = Request(
            "https://pinggio.com/v1/" + path,
            method="POST" if operation_id else "GET",
            data=json.dumps(body, allow_nan=False).encode("utf-8")
            if operation_id
            else None,
            headers={"Accept": "application/json", "Cache-Control": "no-store"},
        )
        if operation_id:
            request.add_unredirected_header("Content-Type", "application/json")
            request.add_unredirected_header("Idempotency-Key", operation_id)
        request.add_unredirected_header("Authorization", "Bearer " + self.__key)
        status: int | None = None
        try:
            with self.__opener.open(request, timeout=self.__timeout) as response:
                status = response.status
                payload = json.load(response)
        except HTTPError as exc:
            hint = key_guidance("invalid_key") if exc.code == 401 else None
            if (
                exc.code in (400, 402)
                and body is not None
                and "max_credits" in body
                and path in ("checks", "analyses", "replies")
            ):
                try:
                    problem = json.loads(exc.read(8192))
                    if isinstance(problem, dict):
                        hint = shortfall(problem.get("guidance"), body["max_credits"])
                except (ValueError, OSError, HTTPException, RecursionError):
                    pass
            exc.close()
            retry = exc.headers.get("Retry-After") if exc.headers else None
            message = hint["message"] if hint else f"Pinggio returned HTTP {exc.code}"
            if operation_id and exc.code == 403:
                message += (
                    ". Check the action permissions and daily limit at "
                    "https://pinggio.com/#integrations before changing the key."
                )
            raise PinggioError(
                message,
                exc.code,
                retry if retry and re.fullmatch(r"[0-9]{1,10}", retry) else None,
                guidance=hint,
            ) from None
        except (URLError, HTTPException, OSError) as exc:
            timed_out = isinstance(getattr(exc, "reason", exc), TimeoutError)
            message = (
                "Pinggio request timed out"
                if timed_out
                else "Pinggio connection failed"
            )
            raise PinggioError(message) from None
        except ValueError:
            message = (
                "Invalid Pinggio JSON"
                if status is not None
                else "Pinggio connection failed"
            )
            raise PinggioError(message, status) from None

        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, list if many else dict):
            raise PinggioError("Unexpected Pinggio response", status)
        return data
