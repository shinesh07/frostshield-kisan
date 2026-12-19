"""Pure card construction. Only the trusted job supplies the reviewed catalogue."""

import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

IST = timezone(timedelta(hours=5, minutes=30))
# Lambda package places content next to advisories. The checkout keeps it at the repository root.
BASE = Path(__file__).resolve().parents[1]
CONTENT = BASE / "content" if (BASE / "content").is_dir() else BASE.parent / "content"
LANGUAGES = ("en-IN", "hi-IN", "te-IN")
KINDS = ("officialWarning", "lateBlightAdvisory")
NO_AUDIO = {"status": "unavailable", "url": None, "expiresAt": None}
NO_WEATHER = {
    "status": "unavailable",
    "point": None,
    "source": None,
    "fetchedAt": None,
    "hours": [],
}


@lru_cache
def words(language):
    if language not in LANGUAGES:
        raise ValueError("Unsupported language")
    return json.loads(
        (CONTENT / "languages" / f"{language}.json").read_text(encoding="utf8")
    )


def instant(value):
    result = datetime.fromisoformat(value)
    if result.tzinfo is None:
        raise ValueError("Offset required")
    return result.astimezone(IST)


def local(value):
    return instant(value).strftime("%d/%m/%Y %H:%M")


def empty(status="unavailable"):
    return {
        "status": status,
        "issuer": None,
        "source": None,
        "issuedAt": None,
        "validFrom": None,
        "validUntil": None,
        "text": None,
    }


def bulletin(records, kind, now, labels):
    # Fail closed on a newer unverified issue rather than resurrecting old advice.
    candidates = []
    for row in records:
        if (row.get("kind"), row.get("district"), row.get("crop")) != (
            kind,
            "ludhiana",
            "potato",
        ):
            continue
        try:
            url = urlsplit(row["source"])
            if (
                url.scheme != "https"
                or url.netloc != "mausam.imd.gov.in"
                or not row["issuer"].strip()
            ):
                continue
            issue = (
                instant(row["issuedAt"])
                if row.get("issuedAt")
                else datetime.strptime(row["issueDate"], "%Y-%m-%d").replace(tzinfo=IST)
            )
            if issue <= now:
                candidates.append((issue, row))
        except (KeyError, ValueError, AttributeError, TypeError):
            continue
    if not candidates:
        return empty("unverified")
    issue, row = max(candidates, key=lambda pair: pair[0])
    result = dict(empty("unverified"), issuer=row["issuer"], source=row["source"])
    if not row.get("issuedAt") or row.get("reviewed") is not True:
        return result
    try:
        start, end = instant(row["validFrom"]), instant(row["validUntil"])
    except (KeyError, TypeError, ValueError):
        return result
    if start >= end or issue >= end or start > now:
        return result
    result.update(
        issuedAt=issue.isoformat(),
        validFrom=start.isoformat(),
        validUntil=end.isoformat(),
    )
    if now >= end:
        result["status"] = "expired"
    else:
        result.update(status="current", text=labels[kind])
    return result


def render(card):
    t = words(card["language"])
    parts = [t["test"]] if card["mode"] == "test" else []
    if card["coverage"] == "unsupported":
        return " ".join(parts + [t["unsupported"]])
    parts.append(t["place"])
    forecast = card["forecast"]
    for kind in KINDS:
        item = card[kind]
        if item["status"] == "current":
            parts.extend(
                [
                    item["text"],
                    t["valid"].format(
                        issuer=item["issuer"], time=local(item["validUntil"])
                    ),
                ]
            )
        elif kind == "officialWarning" and card["watch"]:
            parts.append(t["watch"].format(time=local(card["watch"]["validUntil"])))
        else:
            if item["status"] == "expired":
                parts.append(t["expired"])
            parts.append(t["none" if kind == "officialWarning" else "missing"])
    if forecast["status"] == "fresh":
        first = forecast["hours"][0]
        parts.append(
            t["fresh"].format(time=local(first["time"]), temp=first["temperatureC"])
        )
    elif forecast["status"] == "saved":
        parts.append(t["saved"].format(time=local(forecast["fetchedAt"])))
    else:
        parts.append(t["unavailable"])
    return " ".join(parts)


def version(card):
    body = {k: v for k, v in card.items() if k not in ("requestId", "cardId", "audio")}
    return hashlib.sha256(
        json.dumps(body, sort_keys=True, allow_nan=False).encode()
    ).hexdigest()


def _finish(card):
    card["displayText"] = render(card)
    card["cardId"] = version(card)
    return card


def build_card(district, crop, language, forecast, *, now, records=None):
    """forecast is the Member 1 service result. Never accept records from the client."""
    if now.tzinfo is None or not all(
        re.fullmatch("[a-z0-9-]{1,64}", v) for v in (district, crop)
    ):
        raise ValueError("Invalid selection or timestamp")
    t = words(language)
    card = {
        "mode": "live",
        "requestId": uuid4().hex,
        "language": language,
        "district": district,
        "crop": crop,
        "coverage": "unsupported",
        "watch": None,
        "forecast": NO_WEATHER.copy(),
        "audio": NO_AUDIO.copy(),
        "officialWarning": empty(),
        "lateBlightAdvisory": empty(),
    }
    if (district, crop) != ("ludhiana", "potato"):
        return _finish(card)
    if records is None:
        records = json.loads(
            (CONTENT / "advisories/ludhiana.json").read_text(encoding="utf8")
        )
    card.update(coverage="supported", forecast=forecast)
    for kind in KINDS:
        card[kind] = bulletin(records, kind, now, t)
    # No validated live frost model yet. The simulation has its own data path.
    return _finish(card)


def simulate(scenario, language, *, now):
    """Team-only caller supplies a scenario name, never weather or recipients."""
    if (
        scenario not in ("watch", "warning", "upgrade", "rate-limit", "unavailable")
        or now.tzinfo is None
    ):
        raise ValueError("Invalid scenario or time")
    t = words(language)
    start = now.astimezone(IST).replace(minute=0, second=0, microsecond=0)
    end = start + timedelta(hours=4)
    forecast = NO_WEATHER.copy()
    if scenario != "unavailable":
        saved = scenario == "rate-limit"
        forecast = {
            "status": "saved" if saved else "fresh",
            "point": "Ludhiana, Punjab",
            "source": "https://example.invalid/forecast",
            "fetchedAt": (start - timedelta(hours=int(saved))).isoformat(),
            "hours": [
                {
                    "time": (start + timedelta(hours=i)).isoformat(),
                    "temperatureC": 5 - i,
                    "humidityPct": 70,
                    "windKmh": 4,
                    "cloudPct": 20,
                }
                for i in range(1, 5)
            ],
        }
    card = build_card("ludhiana", "potato", language, forecast, now=now, records=[])
    card["mode"] = "test"
    if scenario in ("watch", "upgrade"):
        card["watch"] = {
            "validFrom": start.isoformat(),
            "validUntil": end.isoformat(),
            "reasons": [t["reason"]],
        }
    if scenario in ("warning", "upgrade"):
        card["officialWarning"] = {
            "status": "current",
            "issuer": t["issuer"],
            "source": "https://example.invalid/warning",
            "issuedAt": start.isoformat(),
            "validFrom": start.isoformat(),
            "validUntil": end.isoformat(),
            "text": t["officialWarning"],
        }
    return _finish(card)
