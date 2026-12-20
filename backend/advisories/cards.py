"""Pure card construction. Only the trusted job supplies the reviewed catalogue."""

import hashlib
import json
import os
import re
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

from advisories.regions import CROPS, DISTRICTS, supported

IST = timezone(timedelta(hours=5, minutes=30))
# Lambda mounts the published content layer at /opt. Tests also exercise a flat bundle.
BASE = Path(__file__).resolve().parents[1]
CONTENT = Path(
    os.environ.get(
        "FROST_CONTENT_ROOT",
        BASE / "content" if (BASE / "content").is_dir() else BASE.parent / "content",
    )
)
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
    if not isinstance(value, str) or not re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}"
        r"(?:[.][0-9]+)?(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])",
        value,
    ):
        raise ValueError("Expected an ISO timestamp with seconds and offset")
    result = datetime.fromisoformat(value)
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


def bulletin(records, kind, now, labels, district="ludhiana", crop="potato"):
    # Select the latest issue *before* validating its source and wording. A bad
    # replacement must not silently reactivate an older, superseded bulletin.
    issues = []
    matched = False
    for row in records:
        if not isinstance(row, dict) or (
            row.get("kind"),
            row.get("district"),
            row.get("crop"),
        ) != (kind, district, crop):
            continue
        matched = True
        try:
            if row.get("issuedAt") is not None:
                issue = instant(row["issuedAt"])
            else:
                # Date-only sources can block older advice but never go live.
                day = datetime.strptime(row["issueDate"], "%Y-%m-%d").date()
                if day > now.astimezone(IST).date():
                    continue
                # Do not assume midnight. Same-day precedence is unresolved.
                issue = datetime.combine(day, datetime.max.time(), tzinfo=IST)
        except (KeyError, TypeError, ValueError, OverflowError):
            return empty("unverified")
        if issue <= now or row.get("issuedAt") is None:
            issues.append((issue, row))
    if not issues:
        return empty("unverified" if matched else "unavailable")
    latest, row = max(issues, key=lambda item: item[0])
    if any(other != row and date == latest for date, other in issues):
        return empty("unverified")
    source, issuer = row.get("source"), row.get("issuer")
    if (
        not isinstance(source, str)
        or not re.fullmatch(
            r"https://mausam[.]imd[.]gov[.]in/[A-Za-z0-9_./?&=%+#~-]+", source
        )
        or not isinstance(issuer, str)
        or not issuer.strip()
        or not issuer.isprintable()
    ):
        return empty("unverified")
    result = dict(empty("unverified"), issuer=issuer, source=source)
    if not row.get("issuedAt") or row.get("reviewed") is not True:
        return result
    try:
        start, end = instant(row["validFrom"]), instant(row["validUntil"])
    except (KeyError, TypeError, ValueError, OverflowError):
        return result
    if start >= end or latest >= end or start > now:
        return result
    result.update(
        issuedAt=latest.isoformat(),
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
    i = LANGUAGES.index(card["language"])
    crop = CROPS[card["crop"]][i]
    parts.append(
        t["place"]
        if (card["district"], card["crop"]) == ("ludhiana", "potato")
        else f"{DISTRICTS[card['district']]['name'][i]}, {crop}."
    )
    forecast = card["forecast"]
    for kind in KINDS:
        if kind == "lateBlightAdvisory" and card["crop"] != "potato":
            continue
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
            parts.append(
                t["none" if kind == "officialWarning" else "missing"].replace(
                    CROPS["potato"][i].lower(), crop.lower()
                )
            )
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
        "forecast": {**NO_WEATHER, "hours": []},
        "audio": NO_AUDIO.copy(),
        "officialWarning": empty(),
        "lateBlightAdvisory": empty(),
    }
    if not supported(district, crop):
        return _finish(card)
    if records is None:
        try:
            records = json.loads(
                (CONTENT / "advisories" / f"{district}.json").read_text(encoding="utf8")
            )
        except (OSError, ValueError):
            records = []
    if not isinstance(records, (list, tuple)):
        records = ()
    # A missing forecast or empty fallback must never hide an official alert.
    # Member 1 validates the units, point, time axis and individual observations.
    if isinstance(forecast, dict) and forecast.get("hours"):
        card["forecast"] = forecast
    card["coverage"] = "supported"
    for kind in KINDS:
        if kind != "lateBlightAdvisory" or crop == "potato":
            card[kind] = bulletin(records, kind, now, t, district, crop)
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
    if scenario not in ("unavailable", "warning"):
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
            "text": t["testWarning"],
        }
    return _finish(card)
