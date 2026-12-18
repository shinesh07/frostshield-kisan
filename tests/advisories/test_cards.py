import json
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from advisories.cards import IST, LANGUAGES, NO_WEATHER, build_card, simulate, words
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

NOW = datetime(2026, 12, 18, 20, 30, tzinfo=IST)
DIR = Path(__file__).resolve().parents[2] / "contracts/schemas"
reg = Registry().with_resources(
    (p.as_uri(), Resource.from_contents(json.loads(p.read_text())))
    for p in DIR.glob("*.json")
)
schema = Draft202012Validator(
    {"$ref": (DIR / "card.json").as_uri()}, registry=reg, format_checker=FormatChecker()
)


def record(**kwargs):
    row = {
        "issuer": "Test",
        "source": "https://mausam.imd.gov.in/test",
        "kind": "officialWarning",
        "district": "ludhiana",
        "crop": "potato",
        "issuedAt": (NOW - timedelta(hours=2)).isoformat(),
        "validFrom": (NOW - timedelta(hours=1)).isoformat(),
        "validUntil": (NOW + timedelta(hours=2)).isoformat(),
        "reviewed": True,
    }
    return {**row, **kwargs}


def card(rows=None):
    c = build_card("ludhiana", "potato", "en-IN", NO_WEATHER, now=NOW, records=rows)
    schema.validate(c)
    return c


@pytest.mark.parametrize("language", LANGUAGES)
@pytest.mark.parametrize(
    "scenario", ["watch", "warning", "upgrade", "unavailable", "rate-limit"]
)
def test_scenarios(language, scenario):
    c = simulate(scenario, language, now=NOW)
    schema.validate(c)
    assert c["mode"] == "test" and c["displayText"].startswith(words(language)["test"])
    assert bool(c["watch"]) == (scenario in ("watch", "upgrade"))
    if scenario == "upgrade":
        assert (
            words(language)["officialWarning"] in c["displayText"]
            and words(language)["watch"].split("{")[0] not in c["displayText"]
        )


@pytest.mark.parametrize(
    "changes",
    [
        {"district": "agra"},
        {"crop": "wheat"},
        {"reviewed": False},
        {"issuedAt": (NOW + timedelta(minutes=1)).isoformat()},
        {"validFrom": (NOW + timedelta(minutes=1)).isoformat()},
        {"validUntil": NOW.isoformat()},
        {"validUntil": None},
        {"source": "https://mausam.imd.gov.in.example.org/"},
        {"validFrom": "2026-01-01"},
    ],
)
def test_suppressed(changes):
    assert card([record(**changes)])["officialWarning"]["text"] is None


def test_independent_and_stable():
    rows = [record(), record(kind="lateBlightAdvisory")]
    a, b = card(rows), card(rows)
    assert (
        a["officialWarning"]["status"] == a["lateBlightAdvisory"]["status"] == "current"
    )
    assert (
        a["watch"] is None
        and a["cardId"] == b["cardId"]
        and a["requestId"] != b["requestId"]
    )
    assert card()["lateBlightAdvisory"]["status"] == "unverified"
    assert (
        card([record(), record(reviewed=False, issuedAt=NOW.isoformat())])[
            "officialWarning"
        ]["status"]
        == "unverified"
    )


@pytest.mark.parametrize("language", LANGUAGES)
def test_unsupported(language):
    c = build_card(
        "agra", "potato", language, {"status": "fresh"}, now=NOW, records=[record()]
    )
    schema.validate(c)
    assert c["displayText"] == words(language)["unsupported"]
    assert c["forecast"]["status"] == "unavailable"
