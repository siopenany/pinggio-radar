"""Local, fixed destinations. Never display a server-provided URL or error body."""

import math
from typing import Literal, NotRequired, TypedDict

_KEYS = "https://pinggio.com/#integrations"
_USAGE = "https://pinggio.com/#usage"


class Guidance(TypedDict):
    code: Literal["missing_key", "invalid_key", "insufficient_credits"]
    message: str
    url: str
    required_credits: NotRequired[float]
    available_credits: NotRequired[float]


def key_guidance(code: Literal["missing_key", "invalid_key"]) -> Guidance:
    message = (
        f"Create a Pinggio API key at {_KEYS}\n"
        "Leave both permissions off for reads. To save a radar or scan, choose "
        "Allow Radar actions through REST and MCP and set a daily limit.\n"
        "New workspaces get 50 free credits. Set PINGGIO_WORKSPACE_KEY privately in your client."
        if code == "missing_key"
        else f"Pinggio could not verify this key. Check the active key or replace an expired or revoked key at {_KEYS}\n"
        "Update PINGGIO_WORKSPACE_KEY in your client. Keep keys out of chat."
    )
    return {"code": code, "url": _KEYS, "message": message}


class PinggioKeyError(ValueError):
    def __init__(self, code: Literal["missing_key", "invalid_key"]):
        self.guidance = key_guidance(code)
        super().__init__(self.guidance["message"])


def credit_guidance(required: object, available: object) -> Guidance | None:
    """Compare a known charge against the available balance, already net of holds."""
    if (
        isinstance(required, bool)
        or not isinstance(required, (int, float))
        or not 0 < required <= 100000
        or not float(2 * required).is_integer()
        or isinstance(available, bool)
        or not isinstance(available, (int, float))
        or not 0 <= available < required
        or not math.isfinite(available)
    ):
        return None
    return {
        "code": "insufficient_credits",
        "url": _USAGE,
        "required_credits": required,
        "available_credits": available,
        "message": (
            f"This action needs {required} credits. You have {available} available. "
            f"Buy credits at {_USAGE}\n"
            "Check the original operation before approving any new action. Never resubmit automatically."
        ),
    }


def shortfall(hint: object, approved: object = None) -> Guidance | None:
    if not isinstance(hint, dict) or hint.get("code") != "insufficient_credits":
        return None
    if approved is not None and hint.get("required_credits") != approved:
        return None
    return credit_guidance(hint.get("required_credits"), hint.get("available_credits"))
