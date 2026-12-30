"""A read-only Pinggio client using the Python standard library."""

import json
import math
import os
import re
from http.client import HTTPException
from typing import Literal, NotRequired, Self, TypedDict, cast
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

__all__ = ["Insights", "Match", "Pinggio", "PinggioError", "Radar", "Run", "Usage"]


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


class Insights(TypedDict):
    total: int
    themes: list[object]
    migrations: list[object]
    painPoints: list[object]
    platforms: NotRequired[list[object]]
    contacted: NotRequired[int]
    won: NotRequired[int]


class PinggioError(Exception):
    """A workspace read failed. Messages omit request headers and response bodies."""

    def __init__(
        self, message: str, status: int | None = None, retry_after: str | None = None
    ):
        super().__init__(message)
        self.status = status
        self.retry_after = retry_after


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


class Pinggio:
    """Read existing records using a Pinggio workspace key. Timeout is in seconds."""

    __slots__ = ("__key", "__opener", "__timeout")

    def __init__(self, workspace_key: str, *, timeout: float = 30):
        if not isinstance(workspace_key, str) or not re.fullmatch(
            r"[\x21-\x7e]+", workspace_key
        ):
            raise ValueError("Provide a Pinggio workspace key without whitespace")
        if isinstance(timeout, bool) or not math.isfinite(timeout) or timeout <= 0:
            raise ValueError("timeout must be a positive number")
        self.__key = workspace_key
        self.__timeout = timeout
        self.__opener = build_opener(_NoRedirect())

    @classmethod
    def from_env(cls, *, timeout: float = 30) -> Self:
        key = os.environ.get("PINGGIO_WORKSPACE_KEY")
        if not key:
            raise ValueError("Set PINGGIO_WORKSPACE_KEY before reading a workspace")
        return cls(key, timeout=timeout)

    def list_monitors(self) -> list[Radar]:
        return cast(list[Radar], self.__get("monitors", many=True))

    def list_matches(
        self, *, monitor: str | None = None, platform: str | None = None
    ) -> list[Match]:
        values = {"monitor": monitor, "platform": platform}
        query = urlencode({k: _field(v) for k, v in values.items() if v is not None})
        path = "matches" + ("?" + query if query else "")
        return cast(list[Match], self.__get(path, many=True))

    def get_match(self, key: str) -> Match:
        return cast(Match, self.__get("matches/" + _segment(key)))

    def get_insights(self) -> Insights:
        return cast(Insights, self.__get("insights"))

    def list_runs(self) -> list[Run]:
        return cast(list[Run], self.__get("runs", many=True))

    def get_run(self, run_id: str) -> Run:
        return cast(Run, self.__get("runs/" + _segment(run_id)))

    def get_usage(self) -> Usage:
        return cast(Usage, self.__get("usage"))

    def __get(self, path: str, *, many: bool = False) -> object:
        request = Request(
            "https://pinggio.com/v1/" + path,
            method="GET",
            headers={"Accept": "application/json", "Cache-Control": "no-store"},
        )
        request.add_unredirected_header("Authorization", "Bearer " + self.__key)
        status: int | None = None
        try:
            with self.__opener.open(request, timeout=self.__timeout) as response:
                status = response.status
                payload = json.load(response)
        except HTTPError as exc:
            exc.close()
            raise PinggioError(
                f"Pinggio returned HTTP {exc.code}",
                exc.code,
                exc.headers.get("Retry-After"),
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
