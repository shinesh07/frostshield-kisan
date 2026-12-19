"""Recheck the trusted server-side version before asynchronous delivery."""

from datetime import timedelta

from .cards import KINDS, instant, version


def deadline(card, now):
    if (
        now.tzinfo is None
        or card["coverage"] != "supported"
        or card["cardId"] != version(card)
    ):
        return None
    if card["mode"] not in ("test", "live") or (
        card["mode"] == "live" and card["watch"]
    ):
        return None
    signals = [card[k] for k in KINDS if card[k]["status"] == "current"]
    if card["watch"]:
        signals.append(card["watch"])
    limits = []
    for item in signals:
        if instant(item["validFrom"]) > now:
            return None
        limits.append(instant(item["validUntil"]))
    weather = card["forecast"]
    if weather["status"] != "unavailable":
        fetched = instant(weather["fetchedAt"])
        if fetched > now:
            return None
        limits.append(instant(weather["hours"][0]["time"]))
        if weather["status"] == "fresh" and card["mode"] == "live":
            limits.append(fetched + timedelta(minutes=15))
    if not limits:
        return None
    end = min(limits)
    return end if end > now else None
