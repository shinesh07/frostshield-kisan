"""Recheck immutable, server-built cards before playback or scheduled delivery."""

import hashlib
import json
from datetime import timedelta

from .cards import KINDS, LANGUAGES, instant, render, version
from .regions import supported


def deadline(card, now):
    """A stale or incomplete stored card cannot be played or mailed."""
    try:
        return _deadline(card, now)
    except (ValueError, TypeError, KeyError, IndexError, OverflowError, AttributeError):
        return None


def _deadline(card, now):
    if (
        now.tzinfo is None
        or card["coverage"] != "supported"
        or not supported(card["district"], card["crop"])
        or card["language"] not in LANGUAGES
        or card["mode"] not in ("test", "live")
        or card["cardId"] != version(card)
        or card["displayText"] != render(card)
    ):
        return None
    weather = card["forecast"]
    if card["watch"] and (card["mode"] != "test" or weather["status"] != "fresh"):
        return None
    limits = []
    for kind in (*KINDS, "watch"):
        item = card[kind]
        if kind == "watch":
            if not item:
                continue
        elif item["status"] != "current":
            continue
        elif instant(item["issuedAt"]) > now:
            return None
        if instant(item["validFrom"]) > now:
            return None
        limits.append(instant(item["validUntil"]))
    if weather["status"] in ("fresh", "saved"):
        fetched = instant(weather["fetchedAt"])
        if fetched > now:
            return None
        limits.append(instant(weather["hours"][0]["time"]))
        if weather["status"] == "fresh" and card["mode"] == "live":
            limits.append(fetched + timedelta(minutes=15))
    elif weather["status"] != "unavailable" or weather["hours"]:
        return None
    if not limits:
        return None
    end = min(limits)
    return end if end > now else None


def eligible_signals(card, *, now):
    """Return one stable version per active hazard, with warning above watch.

    Versions exclude request, weather, translated labels and audio. The worker
    scopes the reservation to the intended audience, language and mode.
    """
    if deadline(card, now) is None:
        return {}
    signals = {}
    for kind in (*KINDS, "watch"):
        item = card[kind]
        if kind == "watch":
            if not item or "officialWarning" in signals:
                continue
        elif item["status"] != "current":
            continue
        fields = ["issuer", "source", "issuedAt", "validFrom", "validUntil"]
        facts = [kind, card["district"], card["crop"], *(item.get(k) for k in fields)]
        signals[kind] = {
            "version": hashlib.sha256(json.dumps(facts).encode()).hexdigest(),
            "issuedAt": item.get("issuedAt", item["validFrom"]),
            "validUntil": item["validUntil"],
        }
    return signals
