"""Shift a Tezos block header so it looks older, without importing mitmproxy."""

import json
import re
from datetime import datetime, timedelta, timezone

from rpcs import LAGS_PATH, RPCS

# /chains/main/blocks/<id> and /chains/main/blocks/<id>/header. Not /hash.
BLOCK_PATH = re.compile(r"^/chains/main/blocks/[^/]+(?:/header)?$")
# Mainnet blocks are about 6 seconds apart. Used only to keep level in step with the shifted timestamp.
BLOCK_SECONDS = 6


def read_lags() -> dict[str, int]:
    if not LAGS_PATH.is_file():
        return {}
    try:
        raw = json.loads(LAGS_PATH.read_text())
    except json.JSONDecodeError:
        return {}
    if not isinstance(raw, dict):
        return {}
    lags: dict[str, int] = {}
    for url, seconds in raw.items():
        if isinstance(url, str) and isinstance(seconds, int) and not isinstance(seconds, bool) and seconds >= 0:
            lags[url] = seconds
    return lags


def rpc_for(host: str, path: str) -> dict | None:
    host = host.lower().split(":")[0].rstrip(".")
    path = path.split("?", 1)[0]
    if len(path) > 1 and path.endswith("/"):
        path = path[:-1]
    for rpc in RPCS:
        if host != rpc["host"]:
            continue
        prefix = rpc["prefix"]
        relative = path
        if prefix:
            if not path.startswith(prefix + "/"):
                continue
            relative = path[len(prefix) :]
        if BLOCK_PATH.match(relative):
            return rpc
    return None


def shift_timestamp(value: object, seconds: int) -> object:
    if not isinstance(value, str):
        return value
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    shifted = parsed - timedelta(seconds=seconds)
    if shifted.tzinfo is None:
        return shifted.strftime("%Y-%m-%dT%H:%M:%S")
    return shifted.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def shift_level(value: object, seconds: int) -> object:
    if isinstance(value, bool) or not isinstance(value, int):
        return value
    return max(0, value - seconds // BLOCK_SECONDS)


def shift_header(header: dict, seconds: int) -> None:
    if "timestamp" in header:
        header["timestamp"] = shift_timestamp(header["timestamp"], seconds)
    if "level" in header:
        header["level"] = shift_level(header["level"], seconds)


def shift_block(payload: object, seconds: int) -> bool:
    """Shift a header body or a full block. Returns whether anything changed."""
    if not isinstance(payload, dict) or seconds <= 0:
        return False
    nested = payload.get("header")
    if isinstance(nested, dict) and "timestamp" in nested:
        shift_header(nested, seconds)
        return True
    if "timestamp" in payload and "level" in payload:
        shift_header(payload, seconds)
        return True
    return False
