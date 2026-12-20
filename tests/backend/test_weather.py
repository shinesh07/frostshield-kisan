import io
import json
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from urllib.error import HTTPError

import boto3
import pytest
import yaml
from api import handler
from jsonschema import Draft202012Validator, FormatChecker
from moto import mock_aws
from weather import provider, service

START = datetime(2026, 12, 18, 23, 45, tzinfo=provider.IST)
CONTRACTS = Path(__file__).resolve().parents[2] / "contracts"
SCHEMAS = yaml.safe_load((CONTRACTS / "openapi.yaml").read_text())["components"][
    "schemas"
]
FORECAST = Draft202012Validator(
    json.loads((CONTRACTS / "schemas/forecast.json").read_text()),
    format_checker=FormatChecker(),
)


@pytest.fixture
def table(monkeypatch):
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-south-1")
    monkeypatch.setenv("WEATHER_TABLE_NAME", "Weather")
    handler.weather_table.cache_clear()
    with mock_aws():
        db = boto3.resource("dynamodb")
        yield db.create_table(
            TableName="Weather",
            BillingMode="PAY_PER_REQUEST",
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"}],
        )
    handler.weather_table.cache_clear()


def payload(now=START):
    first = provider.next_hour(now).replace(tzinfo=None)
    times = [
        (first + i * provider.HOUR).isoformat(timespec="minutes") for i in range(-1, 48)
    ]
    return {
        "latitude": 30.896309,
        "longitude": 75.83432,
        "timezone": "Asia/Kolkata",
        "utc_offset_seconds": 19800,
        "hourly_units": {
            "time": "iso8601",
            "temperature_2m": "°C",
            "relative_humidity_2m": "%",
            "wind_speed_10m": "km/h",
            "cloud_cover": "%",
        },
        "hourly": {
            "time": times,
            "temperature_2m": [4.1] * 49,
            "relative_humidity_2m": [85] * 49,
            "wind_speed_10m": [5.2] * 49,
            "cloud_cover": [0] * 49,
        },
    }


def at(table, now, fetch):
    result = service.forecast(table, fetch, lambda: now)
    FORECAST.validate(result)
    return result


def throttled():
    raise HTTPError(provider.URL, 429, "Too many requests", {}, None)


def unexpected():
    pytest.fail("unexpected provider call")


def test_live_then_backoff_recovery_and_expiry(table):
    fresh = at(table, START, payload)
    assert fresh["status"] == "fresh" and len(fresh["hours"]) == 48
    assert fresh["hours"][0]["time"] == "2026-12-19T00:00:00+05:30"
    assert fresh["hours"][-1]["time"] == "2026-12-20T23:00:00+05:30"
    assert at(table, START + timedelta(minutes=5), unexpected) == fresh
    later = START + provider.HOUR
    saved = at(table, later, throttled)
    assert saved == {**fresh, "hours": fresh["hours"][1:], "status": "saved"}
    assert at(table, later + timedelta(seconds=30), unexpected) == saved
    retry = later + timedelta(minutes=1)
    new = at(table, retry, lambda: payload(retry))
    assert new["status"] == "fresh" and new["fetchedAt"] == retry.isoformat()
    assert at(table, retry + 48 * provider.HOUR, throttled) == service.unavailable()


@pytest.mark.parametrize(
    "error", [TimeoutError(), HTTPError(provider.URL, 503, "", {}, None)]
)
def test_cold_outage(table, error):
    def fail():
        raise error

    assert at(table, START, fail) == service.unavailable()
    assert at(table, START, unexpected) == service.unavailable()


@pytest.mark.parametrize(
    "case",
    [
        "zone",
        "units",
        "gap",
        "duplicate",
        "short",
        "null",
        "negative",
        "bool",
        "nan",
        "bad_pct",
        "missing",
    ],
)
def test_invalid_refresh_preserves_snapshot(table, case):
    at(table, START, payload)
    before = table.get_item(Key=service.KEY)["Item"]["snapshot"]
    now = START + provider.HOUR
    bad = payload(now)
    hours = bad["hourly"]
    if case == "zone":
        bad["utc_offset_seconds"] = 0
    elif case == "units":
        bad["hourly_units"]["wind_speed_10m"] = "mph"
    elif case == "gap":
        hours["time"][5] = hours["time"][7]
    elif case == "duplicate":
        hours["time"][8] = hours["time"][7]
    elif case == "short":
        hours["time"].pop()
    elif case == "null":
        hours["temperature_2m"][2] = None
    elif case == "negative":
        hours["wind_speed_10m"][2] = -1
    elif case == "bool":
        hours["cloud_cover"][2] = True
    elif case == "nan":
        hours["temperature_2m"][2] = float("nan")
    elif case == "bad_pct":
        hours["relative_humidity_2m"][2] = 101
    else:
        del hours["cloud_cover"]
    assert at(table, now, lambda: bad)["status"] == "saved"
    assert table.get_item(Key=service.KEY)["Item"]["snapshot"] == before


def test_late_refresh_cannot_overwrite_newer_snapshot(table):
    newer = START + timedelta(minutes=2)

    def slow_fetch():
        assert at(table, START, unexpected) == service.unavailable()
        at(table, newer, lambda: payload(newer))
        return payload()

    at(table, START, slow_fetch)
    assert at(table, newer, unexpected)["fetchedAt"] == newer.isoformat()


def request(path, district=None):
    event = {
        "requestContext": {"http": {"method": "GET", "path": path}},
        "queryStringParameters": {"district": district} if district else None,
    }
    res = handler.handler(event, SimpleNamespace(aws_request_id="req-123"))
    body = json.loads(res["body"])
    if res["statusCode"] != 200:
        Draft202012Validator(SCHEMAS["Error"]).validate(body)
    elif path == "/api/health":
        Draft202012Validator(SCHEMAS["Health"]).validate(body)
    else:
        FORECAST.validate(body)
    return res["statusCode"], body


@pytest.mark.parametrize(
    "district,code",
    [
        (None, 400),
        ("Ludhiana", 400),
        ("a" * 65, 400),
        ("ludhiana,agra", 400),
        ("unknown", 404),
    ],
)
def test_input_validation_before_storage(district, code):
    assert request("/api/forecast", district)[0] == code


def test_gateway_to_dynamodb(table, monkeypatch):
    monkeypatch.setattr(
        provider,
        "urlopen",
        lambda *args, **kwargs: io.BytesIO(
            json.dumps(payload(datetime.now(provider.IST))).encode()
        ),
    )
    assert request("/api/health") == (200, {"status": "ok", "requestId": "req-123"})
    status, body = request("/api/forecast", "ludhiana")
    assert status == 200 and body["status"] == "fresh"
    assert table.get_item(Key=service.KEY)["Item"]["fetchedAt"] == body["fetchedAt"]


def test_unconfigured_storage(monkeypatch):
    handler.weather_table.cache_clear()
    monkeypatch.delenv("WEATHER_TABLE_NAME", raising=False)
    assert request("/api/health")[1]["status"] == "degraded"
    assert request("/api/forecast", "ludhiana")[0] == 503


def test_gateway_malformed_response_does_not_return_503(table, monkeypatch):
    monkeypatch.setattr(provider, "urlopen", lambda *a, **kw: io.BytesIO(b"not json"))
    assert request("/api/forecast", "ludhiana") == (200, service.unavailable())


def test_corrupt_cache_during_outage(table):
    table.put_item(Item={**service.KEY, "snapshot": "{}"})
    assert at(table, START, throttled) == service.unavailable()


@pytest.mark.parametrize(
    "change",
    [
        {"latitude": 27.18, "longitude": 78.01},
        {"latitude": None},
        {"longitude": float("nan")},
        {"longitude": True},
        {"latitude": "30.9010"},
        {"latitude": 31.1},
    ],
)
def test_wrong_point_cannot_replace_valid_weather(table, change):
    old = at(table, START, payload)
    later = START + timedelta(minutes=20)
    result = at(table, later, lambda: {**payload(later), **change})
    assert result == {**old, "hours": old["hours"][1:], "status": "saved"}
    assert json.loads(table.get_item(Key=service.KEY)["Item"]["snapshot"]) == old


@pytest.mark.parametrize(
    "distance_km,expected", [(14.99, "fresh"), (15.01, "unavailable")]
)
def test_pilot_grid_boundary(table, distance_km, expected):
    data = payload()
    data.update(
        latitude=provider.LATITUDE + distance_km / 111.2, longitude=provider.LONGITUDE
    )
    assert at(table, START, lambda: data)["status"] == expected


def test_pre_validation_snapshot_is_never_reused(table):
    old = provider.normalize(payload(), START)
    table.put_item(
        Item={"pk": "live#ludhiana#forecast-v1", "snapshot": json.dumps(old)}
    )
    assert at(table, START, throttled) == service.unavailable()
    later = START + timedelta(minutes=2)
    assert at(table, later, lambda: payload(later))["status"] == "fresh"


def test_missing_coordinates_cold_start(table):
    data = payload()
    del data["latitude"]
    assert at(table, START, lambda: data) == service.unavailable()


@pytest.mark.parametrize("field", ["point", "source"])
def test_unrelated_cache_is_not_relabelled(table, field):
    old = at(table, START, payload)
    old[field] = "wrong"
    table.put_item(Item={**service.KEY, "snapshot": json.dumps(old)})
    assert at(table, START, throttled) == service.unavailable()


def test_hour_boundary_forces_refresh(table):
    before = START.replace(minute=59)
    after = before + timedelta(minutes=2)
    at(table, before, payload)
    refreshed = at(table, after, lambda: payload(after))
    assert refreshed["hours"][0]["time"] == "2026-12-19T01:00:00+05:30"
    assert refreshed["fetchedAt"] == after.isoformat()


def test_refresh_lease_blocks_second_fetch(table):
    def first_fetch():
        assert at(table, START, unexpected) == service.unavailable()
        return payload()

    assert at(table, START, first_fetch)["status"] == "fresh"
    assert at(table, START, unexpected)["status"] == "fresh"


def advisory(district="ludhiana", crop="potato", language="en-IN", method="GET"):
    result = handler.handler(
        {
            "requestContext": {"http": {"method": method, "path": "/api/advisory"}},
            "queryStringParameters": {
                "district": district,
                "crop": crop,
                "language": language,
            },
        },
        SimpleNamespace(aws_request_id="check-1"),
    )
    body = json.loads(result["body"])
    assert body["requestId"] == "check-1"
    assert result["headers"]["cache-control"] == "no-store"
    return result["statusCode"], body


@pytest.mark.parametrize("lang", ["en-IN", "hi-IN", "te-IN"])
def test_connected_read(table, monkeypatch, lang):
    from advisories.cards import words

    monkeypatch.setattr(
        provider,
        "urlopen",
        lambda *args, **kw: io.BytesIO(
            json.dumps(payload(datetime.now(provider.IST))).encode()
        ),
    )
    status, card = advisory(language=lang)
    assert status == 200 and card["mode"] == "live" and card["language"] == lang
    assert (
        card["forecast"]["status"] == "fresh" and len(card["forecast"]["hours"]) == 48
    )
    assert words(lang)["place"] in card["displayText"]
    assert card["watch"] is None and card["audio"]["url"] is None
    assert table.scan()["Count"] == 1


def test_advisory_validation_precedes_weather(monkeypatch):
    monkeypatch.setattr(handler, "weather_table", unexpected)
    for district, crop in [("unknown", "potato"), ("ludhiana", "unknown")]:
        code, card = advisory(district, crop)
        assert code == 200 and card["coverage"] == "unsupported"
    assert advisory(crop="!")[0] == 400
    assert advisory(language="ta-IN")[0] == 400
    assert advisory(method="POST")[0] == 404


def test_warning_survives_storage_failure(monkeypatch, tmp_path):
    from advisories import cards

    now = datetime.now(provider.IST)
    row = {
        "district": "ludhiana",
        "crop": "potato",
        "issuer": "Test",
        "kind": "officialWarning",
        "reviewed": True,
        "source": "https://mausam.imd.gov.in/test",
        "issuedAt": now.isoformat(),
        "validFrom": now.isoformat(),
        "validUntil": (now + provider.HOUR).isoformat(),
    }
    (tmp_path / "advisories").mkdir()
    (tmp_path / "advisories/ludhiana.json").write_text(json.dumps([row]))
    (tmp_path / "languages").symlink_to(
        cards.CONTENT / "languages", target_is_directory=True
    )
    monkeypatch.setattr(cards, "CONTENT", tmp_path)
    handler.weather_table.cache_clear()
    monkeypatch.delenv("WEATHER_TABLE_NAME", raising=False)
    code, card = advisory()
    assert code == 200 and card["forecast"]["status"] == "unavailable"
    assert card["officialWarning"]["status"] == "current"
    assert "Test" in card["displayText"]


def test_live_confirmation_limits(table, monkeypatch):
    from unittest.mock import Mock

    from api import live

    monkeypatch.setenv("LIMIT_TABLE", "Weather")
    monkeypatch.setenv("WEB_ORIGIN", "https://demo.example")
    for key in ("EN", "HI", "TE"):
        monkeypatch.setenv("TOPIC_" + key, key)
    sns = Mock()
    monkeypatch.setattr(live.boto3, "client", lambda *a, **kw: sns)
    data = {
        "email": "pilot@example.org",
        "language": "hi-IN",
        "district": "ludhiana",
        "crop": "potato",
    }
    event = {
        "headers": {
            "content-type": "application/json",
            "origin": "https://demo.example",
        },
        "requestContext": {
            "http": {
                "method": "POST",
                "path": "/api/subscribe",
                "sourceIp": "192.0.2.2",
            }
        },
        "body": json.dumps(data),
    }
    assert live.handler({**event, "headers": {}}, None)["statusCode"] == 403
    assert (
        live.handler({**event, "body": json.dumps({**data, "crop": "unknown"})}, None)[
            "statusCode"
        ]
        == 400
    )
    assert live.handler(event, None)["statusCode"] == 202
    assert live.handler(event, None)["statusCode"] == 429
    sns.subscribe.assert_called_once_with(
        TopicArn="HI", Protocol="email", Endpoint=data["email"]
    )
    assert data["email"] not in str(table.scan()["Items"])


def test_live_audio_scope_and_quota(table, monkeypatch):
    from api import live

    monkeypatch.setenv("LIMIT_TABLE", "Weather")
    now = datetime.now(provider.IST)
    assert live.allowance("voice", 1, now)
    assert not live.allowance("voice", 1, now)
    assert live.allowance("voice", 1, now + timedelta(days=1))
    query = {"language": "te-IN", "cardId": "invalid"}
    event = {
        "requestContext": {"http": {"method": "GET", "path": "/api/audio"}},
        "queryStringParameters": query,
    }
    assert live.handler(event, None)["statusCode"] == 404
    monkeypatch.setattr(live, "render", lambda card, now: card["audio"])
    query["cardId"] = live.current("te-IN", now)["cardId"]
    assert live.handler(event, None)["statusCode"] == 200
    query["language"] = "en-IN"
    assert live.handler(event, None)["statusCode"] == 404


def test_regional_forecast_cache_and_playback(table):
    from advisories.regions import DISTRICTS, point
    from api import live

    now = datetime.now(provider.IST)
    for slug, region in DISTRICTS.items():
        raw = {**payload(now), "latitude": region["lat"], "longitude": region["lon"]}
        fresh = service.forecast(table, lambda raw=raw: raw, lambda: now, district=slug)
        assert fresh["point"] == point(slug)
        assert service.forecast(table, unexpected, lambda: now, district=slug) == fresh
        assert live.current("te-IN", now, slug, "groundnut")["forecast"] == fresh
    assert table.scan()["Count"] == 10
    for slug in DISTRICTS:
        later = now + timedelta(minutes=20)
        saved = service.forecast(
            table, throttled, lambda later=later: later, district=slug
        )
        assert saved["point"] == point(slug) and saved["status"] == "saved"
    with pytest.raises(ValueError):
        provider.normalize(payload(now), now, "kurnool")


def test_topics_do_not_mix_recipients(monkeypatch):
    from advisories.regions import CROPS, DISTRICTS
    from api.live import topics

    monkeypatch.setenv(
        "REGIONAL_PREFIX", "arn:aws:sns:ap-south-1:000000000000:pilot-region-"
    )
    for language in ("EN", "HI", "TE"):
        monkeypatch.setenv("TOPIC_" + language, language)
    names = [topic for d in DISTRICTS for c in CROPS for topic in topics(d, c).values()]
    assert len(names) == len(set(names)) == 240
    with pytest.raises(ValueError):
        topics("unknown", "groundnut")


def test_regional_opt_in_is_scoped_and_audio_rejects_other_crops(table, monkeypatch):
    from api import live

    sns = boto3.client("sns")
    account = boto3.client("sts").get_caller_identity()["Account"]
    monkeypatch.setenv("WEB_ORIGIN", "https://demo.example")
    monkeypatch.setenv("LIMIT_TABLE", "Weather")
    monkeypatch.setenv(
        "REGIONAL_PREFIX", f"arn:aws:sns:ap-south-1:{account}:pilot-region-"
    )
    data = {
        "email": "test@example.invalid",
        "district": "guntur",
        "crop": "paddy",
        "language": "te-IN",
    }
    event = {
        "requestContext": {
            "http": {
                "method": "POST",
                "path": "/api/subscribe",
                "sourceIp": "192.0.2.17",
            }
        },
        "headers": {
            "origin": "https://demo.example",
            "content-type": "application/json",
        },
        "body": json.dumps(data),
    }
    assert live.handler(event, None)["statusCode"] == 202
    assert [topic["TopicArn"] for topic in sns.list_topics()["Topics"]] == [
        live.topics("guntur", "paddy")["te-IN"]
    ]
    assert len(sns.list_subscriptions()["Subscriptions"]) == 1
    card = live.current("te-IN", datetime.now(provider.IST), "guntur", "paddy")
    event = {
        "requestContext": {"http": {"method": "GET", "path": "/api/audio"}},
        "queryStringParameters": {
            "district": "guntur",
            "crop": "wheat",
            "language": "te-IN",
            "cardId": card["cardId"],
        },
    }
    assert live.handler(event, None)["statusCode"] == 404
