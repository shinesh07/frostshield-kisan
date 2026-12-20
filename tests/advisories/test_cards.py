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
            words(language)["testWarning"] in c["displayText"]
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
        "unknown", "potato", language, {"status": "fresh"}, now=NOW, records=[record()]
    )
    schema.validate(c)
    assert c["displayText"] == words(language)["unsupported"]
    assert c["forecast"]["status"] == "unavailable"


@pytest.mark.parametrize("language", LANGUAGES)
def test_outage_warning_is_explicitly_simulated(language):
    c = simulate("warning", language, now=NOW)
    labels = words(language)
    assert c["forecast"] == NO_WEATHER and c["watch"] is None
    assert c["officialWarning"]["text"] == labels["testWarning"]
    for part in (labels["testWarning"], labels["issuer"], labels["unavailable"]):
        assert part in c["displayText"]


@pytest.mark.parametrize("language", LANGUAGES)
def test_live_guidance_is_specific_to_hazard_location_and_language(language):
    rows = [
        record(crop="sugarcane"),
        record(district="agra"),
        record(kind="lateBlightAdvisory"),
    ]
    c = build_card("ludhiana", "potato", language, None, now=NOW, records=rows)
    schema.validate(c)
    assert c["officialWarning"]["status"] == "unavailable"
    assert c["lateBlightAdvisory"]["text"] == words(language)["lateBlightAdvisory"]
    assert words(language)["none"] in c["displayText"]
    assert "18/12/2026 22:30" in c["displayText"]
    assert c["watch"] is None


@pytest.mark.parametrize(
    "changes",
    [
        {"source": "https://mausam.imd.gov.in/invalid url"},
        {"source": "https://mausam.imd.gov.in@wrong.example/"},
        {"issuer": "Unsafe\nheading"},
        {"issuer": None},
        {"validFrom": "2026-12-18T18:00:00+04:99"},
        {"validUntil": None},
        {"reviewed": "true"},
        {"issuedAt": None, "issueDate": "2026-12-18"},
        {"issuedAt": "missing"},
    ],
)
def test_new_bad_issue_cannot_resurrect_an_older_notice(changes):
    new = {**record(issuedAt=NOW.isoformat()), **changes}
    for rows in ([new, record()], [record(), new]):
        c = card(rows + [record(kind="lateBlightAdvisory")])
        assert c["officialWarning"]["status"] == "unverified"
        assert c["officialWarning"]["text"] is None
        assert c["lateBlightAdvisory"]["status"] == "current"


def test_issue_selection_and_exclusive_expiry():
    row = record(validFrom=NOW.isoformat())
    future = record(issuedAt=(NOW + timedelta(seconds=1)).isoformat())
    assert card([future])["officialWarning"]["status"] == "unverified"
    assert card([row, future, row])["officialWarning"]["status"] == "current"
    conflict = {**row, "issuer": "Different"}
    assert card([row, conflict])["officialWarning"]["status"] == "unverified"
    expired = record(
        issuedAt=(NOW - timedelta(minutes=1)).isoformat(), validUntil=NOW.isoformat()
    )
    result = card([expired, row])["officialWarning"]
    assert result["status"] == "expired" and result["text"] is None
    assert result["validUntil"] == NOW.isoformat()


def test_absent_or_malformed_inputs():
    for records in ([], [None, 42, {}], {"missing": True}):
        assert card(records)["officialWarning"]["status"] == "unavailable"
    for forecast in (None, {}, {"status": "fresh", "hours": []}):
        c = build_card(
            "ludhiana", "potato", "en-IN", forecast, now=NOW, records=[record()]
        )
        schema.validate(c)
        assert c["officialWarning"]["status"] == "current"
        assert c["forecast"] == NO_WEATHER


@pytest.mark.parametrize("status", ["fresh", "saved"])
def test_cold_forecast_alone_cannot_create_advice(status):
    forecast = json.loads((DIR.parent / "examples" / "fresh.json").read_text())[
        "forecast"
    ]
    forecast["status"] = status
    forecast["hours"][0]["temperatureC"] = -5
    c = build_card("ludhiana", "potato", "en-IN", forecast, now=NOW, records=[])
    schema.validate(c)
    assert c["watch"] is None
    assert c["officialWarning"]["text"] is c["lateBlightAdvisory"]["text"] is None


def test_lambda_layout(tmp_path):
    import runpy
    import shutil

    root = DIR.parents[1]
    shutil.copytree(root / "backend/advisories", tmp_path / "advisories")
    shutil.copytree(root / "content", tmp_path / "content")
    module = runpy.run_path(str(tmp_path / "advisories/cards.py"))
    for language in LANGUAGES:
        c = module["build_card"]("ludhiana", "potato", language, NO_WEATHER, now=NOW)
        schema.validate(c)
        assert c["lateBlightAdvisory"] == card()["lateBlightAdvisory"]
        assert words(language)["place"] in c["displayText"]


def test_regional_cards_and_bulletin_isolation():
    from collections import Counter

    from advisories.regions import CROPS, DISTRICTS, catalogue

    assert len(CROPS) == 8 and len(catalogue["states"]) == 5
    assert Counter(d["state"] for d in DISTRICTS.values()) == {
        s: 2 for s in catalogue["states"]
    }
    versions = set()
    for district, region in DISTRICTS.items():
        for crop, names in CROPS.items():
            for i, lang in enumerate(LANGUAGES):
                result = build_card(
                    district,
                    crop,
                    lang,
                    None,
                    now=NOW,
                    records=[record(district="kurnool", crop="paddy")],
                )
                schema.validate(result)
                assert result["coverage"] == "supported"
                assert region["name"][i] in result["displayText"]
                assert names[i].lower() in result["displayText"].lower()
                assert (result["officialWarning"]["status"] == "current") == (
                    (district, crop) == ("kurnool", "paddy")
                )
                if crop != "potato":
                    assert (
                        CROPS["potato"][i].lower() not in result["displayText"].lower()
                    )
                versions.add(result["cardId"])
    assert len(versions) == 240
