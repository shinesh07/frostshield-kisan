import base64
import io
import json
from datetime import datetime, timedelta
from unittest.mock import Mock

import boto3
import pytest
from advisories.cards import (
    IST,
    LANGUAGES,
    NO_WEATHER,
    build_card,
    simulate,
    version,
    words,
)
from advisories.validity import eligible_signals
from botocore.exceptions import ClientError, ReadTimeoutError
from moto import mock_aws
from notifications.email import Mailer, message
from speech import audio

NOW = datetime(2026, 12, 18, 20, 30, tzinfo=IST)
MP3 = b"ID3-synthetic-test-data"
INBOX = "team@example.invalid"


@pytest.fixture
def services():
    with mock_aws():
        session = boto3.Session(region_name="ap-south-1")
        s3 = session.client("s3")
        s3.create_bucket(
            Bucket="pilot-test-only",
            CreateBucketConfiguration={"LocationConstraint": "ap-south-1"},
        )
        sns = session.client("sns")
        topics = {lang: sns.create_topic(Name=lang)["TopicArn"] for lang in LANGUAGES}
        test = sns.create_topic(Name="simulated")["TopicArn"]
        sns.subscribe(TopicArn=test, Protocol="email", Endpoint=INBOX)
        table = session.resource("dynamodb").create_table(
            TableName="Delivery",
            BillingMode="PAY_PER_REQUEST",
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"}],
        )
        mailer = Mailer(
            table=table,
            sns=sns,
            live_topics=topics,
            test_topic=test,
            test_inbox=INBOX,
            base_url="https://example.invalid",
        )
        yield s3, mailer


def play(card, s3, polly, **overrides):
    params = {
        "language": card["language"],
        "bucket": "pilot-test-only",
        "clock": lambda: NOW,
    }
    return audio.playback(card, s3=s3, polly=polly, **(params | overrides))


@pytest.mark.parametrize("language", LANGUAGES)
def test_playback_and_reuse(services, language, monkeypatch):
    s3, _ = services
    polly = Mock()
    polly.synthesize_speech.return_value = {"AudioStream": io.BytesIO(MP3)}
    connection = Mock()
    mock_https = Mock(return_value=connection)
    monkeypatch.setattr(audio, "HTTPSConnection", mock_https)
    result = connection.getresponse.return_value
    result.status = 200
    result.read.return_value = json.dumps(
        {"audios": [base64.b64encode(MP3).decode()]}
    ).encode()
    c = simulate("watch", language, now=NOW)
    for _ in range(2):
        a = play(c, s3, polly, sarvam_key="dummy-provider-credential")
        assert a["status"] == "ready" and a["url"].startswith("https://")
        assert "dummy-provider-credential" not in a["url"]
        assert datetime.fromisoformat(a["expiresAt"]) == NOW + timedelta(minutes=5)
    if language == "te-IN":
        polly.synthesize_speech.assert_not_called()
        connection.request.assert_called_once()
        params = json.loads(connection.request.call_args.args[2])
        assert (
            params["language_code"] == language and params["text"] == c["displayText"]
        )
    else:
        mock_https.assert_not_called()
        polly.synthesize_speech.assert_called_once_with(
            VoiceId="Kajal",
            Engine="neural",
            LanguageCode=language,
            TextType="text",
            OutputFormat="mp3",
            Text=c["displayText"].replace(" · ", ", "),
        )
    assert (
        play(c, s3, polly, clock=lambda: NOW + timedelta(hours=4))["status"]
        == "unavailable"
    )
    assert play(c, s3, polly, language="wrong")["status"] == "unavailable"


def test_speech_failure(services):
    s3, _ = services
    c = simulate("watch", "te-IN", now=NOW)
    assert play(c, s3, Mock())["status"] == "unavailable"
    assert c["displayText"]
    c = simulate("watch", "en-IN", now=NOW)
    polly = Mock()
    polly.synthesize_speech.side_effect = OSError()
    assert play(c, s3, polly)["status"] == "unavailable"


@pytest.mark.parametrize("language", LANGUAGES)
def test_test_only_upgrade(services, language):
    _, m = services
    m.sns.publish = Mock(wraps=m.sns.publish)
    watch = simulate("watch", language, now=NOW)
    with pytest.raises(ValueError):
        m.publish(watch, now=NOW)
    for scenario, outcome in [
        ("watch", "accepted"),
        ("watch", "duplicate_or_deferred"),
        ("upgrade", "accepted"),
        ("warning", "duplicate_or_deferred"),
        ("rate-limit", "suppressed"),
        ("unavailable", "suppressed"),
    ]:
        assert (
            m.publish(simulate(scenario, language, now=NOW), test=True, now=NOW)
            == outcome
        )
    assert m.sns.publish.call_count == 2
    for call in m.sns.publish.call_args_list:
        args = call.kwargs
        assert args["TopicArn"] == m.test and "TEST" in args["Subject"]
        assert words(language)["test"] in args["Message"]
    assert m.publish(watch, test=True, now=NOW + timedelta(hours=5)) == "suppressed"


def test_subscriber_consent_and_live_delivery(services):
    _, m = services
    mailbox = "example@example.invalid"
    receipt = m.subscribe(
        email=mailbox, language="hi-IN", crop="potato", district="ludhiana"
    )
    assert receipt["status"] == "confirmation_requested"
    topic = m.live["hi-IN"]
    sub = m.sns.list_subscriptions_by_topic(TopicArn=topic)["Subscriptions"][0]
    assert sub["Endpoint"] == mailbox and sub["TopicArn"] == m.live["hi-IN"]
    row = {
        "issuer": "Test",
        "source": "https://mausam.imd.gov.in/test",
        "kind": "officialWarning",
        "district": "ludhiana",
        "crop": "potato",
        "issuedAt": NOW.isoformat(),
        "reviewed": True,
        "validFrom": NOW.isoformat(),
        "validUntil": (NOW + timedelta(hours=1)).isoformat(),
    }
    c = build_card("ludhiana", "potato", "hi-IN", NO_WEATHER, now=NOW, records=[row])
    m.sns.publish = Mock(wraps=m.sns.publish)
    with pytest.raises(ValueError):
        m.publish(c, now=NOW, test=True)
    assert m.publish(c, now=NOW) == "accepted"
    assert m.sns.publish.call_args.kwargs["TopicArn"] == m.live["hi-IN"]
    assert c["displayText"] in m.sns.publish.call_args.kwargs["Message"]
    m.sns.unsubscribe(SubscriptionArn=sub["SubscriptionArn"])
    assert not m.sns.list_subscriptions_by_topic(TopicArn=topic)["Subscriptions"]
    assert m.publish(c, now=NOW) == "suppressed"
    m.sns.publish.assert_called_once()


def test_uncertain_publish_not_replayed(services):
    _, m = services
    c = simulate("watch", "hi-IN", now=NOW)
    m.sns.publish = Mock(
        side_effect=ReadTimeoutError(endpoint_url="https://example.invalid")
    )
    assert m.publish(c, now=NOW, test=True) == "review"
    assert (
        m.publish(c, now=NOW + timedelta(minutes=2), test=True)
        == "duplicate_or_deferred"
    )
    assert m.sns.publish.call_count == 1


def test_limited_retry(services):
    _, m = services
    c = simulate("watch", "te-IN", now=NOW)
    m.sns.publish = Mock(
        side_effect=ClientError({"Error": {"Code": "Throttling"}}, "Publish")
    )
    for i in range(4):
        outcome = m.publish(c, now=NOW + timedelta(minutes=i), test=True)
        assert outcome == ["retry", "retry", "failed", "duplicate_or_deferred"][i]
    assert m.sns.publish.call_count == 3


def test_private_only_mode(services):
    _, m = services
    private = Mailer(
        sns=m.sns,
        store=m.store,
        live_topics={},
        test_topic=m.test,
        test_inbox=INBOX,
        base_url=None,
    )
    private.sns.publish = Mock(wraps=m.sns.publish)
    c = simulate("watch", "en-IN", now=NOW)
    assert private.publish(c, test=True, now=NOW) == "accepted"
    assert "https://" not in private.sns.publish.call_args.kwargs["Message"]
    with pytest.raises(ValueError):
        private.subscribe(
            email="mail@example.invalid",
            language="en-IN",
            district="ludhiana",
            crop="potato",
        )
    with pytest.raises(ValueError):
        private.publish(
            build_card("ludhiana", "potato", "en-IN", NO_WEATHER, now=NOW), now=NOW
        )


def test_no_double_test_subject_and_no_stale_audio(services):
    s3, mailer = services
    c = simulate("watch", "en-IN", now=NOW)
    mailer.sns.publish = Mock(wraps=mailer.sns.publish)
    assert mailer.publish(c, test=True, now=NOW) == "accepted"
    assert mailer.sns.publish.call_args.kwargs["Subject"].count("TEST") == 1
    c["displayText"] = "different content"
    assert play(c, s3, Mock())["status"] == "unavailable"


@pytest.mark.parametrize("language", LANGUAGES)
def test_test_warning_uses_the_card_script_during_outage(
    services, language, monkeypatch
):
    s3, m = services
    c = simulate("warning", language, now=NOW)
    subject, body = message(c, None)
    assert c["forecast"] == NO_WEATHER
    assert subject.startswith("[TEST") and body == c["displayText"]
    assert words(language)["unavailable"] in body
    synth = Mock(return_value=MP3)
    monkeypatch.setattr(audio, "synthesize", synth)
    assert play(c, s3, None)["status"] == "ready"
    assert synth.call_args.args[0]["displayText"] == body
    m.sns.publish = Mock(wraps=m.sns.publish)
    assert m.publish(c, now=NOW, test=True) == "accepted"
    m.sns.publish.assert_called_once_with(
        TopicArn=m.test, Subject=subject, Message=body
    )
    # Reordered events cannot downgrade a warning or replay its upgrade.
    for scenario in ("watch", "upgrade"):
        assert (
            m.publish(simulate(scenario, language, now=NOW), now=NOW, test=True)
            == "duplicate_or_deferred"
        )


def test_test_topic_requires_only_the_configured_confirmed_inbox(services):
    _, m = services
    c = simulate("watch", "te-IN", now=NOW)
    m.sns.publish = Mock()
    for address in (None, "other@example.invalid"):
        m.test_inbox = address
        assert m.publish(c, test=True, now=NOW) == "suppressed"
    m.test_inbox = INBOX
    m.sns.subscribe(TopicArn=m.test, Protocol="email", Endpoint="other@example.invalid")
    assert m.publish(c, test=True, now=NOW) == "suppressed"
    m.sns.publish.assert_not_called()
    assert m.store.table.scan()["Count"] == 0


def test_audience_pending_pagination_and_service_failure(services):
    _, m = services
    c = simulate("watch", "en-IN", now=NOW)
    sub = m.sns.list_subscriptions_by_topic(TopicArn=m.test)["Subscriptions"][0]
    m.sns.publish = Mock()
    m.sns.get_paginator = Mock()
    pages = m.sns.get_paginator.return_value.paginate
    pages.return_value = [
        {"Subscriptions": [{**sub, "SubscriptionArn": "PendingConfirmation"}]}
    ]
    assert m.publish(c, test=True, now=NOW) == "suppressed"
    pages.return_value = [
        {"Subscriptions": [sub]},
        {"Subscriptions": [{**sub, "Protocol": "https"}]},
    ]
    assert m.publish(c, test=True, now=NOW) == "suppressed"
    pages.side_effect = ClientError(
        {"Error": {"Code": "AccessDenied"}}, "ListSubscriptionsByTopic"
    )
    assert m.publish(c, test=True, now=NOW) == "audience_unavailable"
    m.sns.publish.assert_not_called()
    assert m.store.table.scan()["Count"] == 0


def test_joint_bulletins_use_independent_versions(services):
    _, m = services
    m.subscribe(
        email="optin@example.invalid",
        language="en-IN",
        district="ludhiana",
        crop="potato",
    )
    m.sns.publish = Mock(wraps=m.sns.publish)
    frost = {
        "kind": "officialWarning",
        "issuer": "Test",
        "source": "https://mausam.imd.gov.in/test",
        "district": "ludhiana",
        "crop": "potato",
        "reviewed": True,
        "issuedAt": NOW.isoformat(),
        "validFrom": NOW.isoformat(),
        "validUntil": (NOW + timedelta(hours=4)).isoformat(),
    }
    disease = {
        **frost,
        "kind": "lateBlightAdvisory",
        "validUntil": (NOW + timedelta(hours=1)).isoformat(),
    }

    def evaluate(at):
        return build_card(
            "ludhiana", "potato", "en-IN", NO_WEATHER, now=at, records=[frost, disease]
        )

    both = evaluate(NOW)
    assert len(eligible_signals(both, now=NOW)) == 2
    assert m.publish(both, now=NOW) == "accepted"
    later = NOW + timedelta(hours=1)
    assert evaluate(later)["lateBlightAdvisory"]["status"] == "expired"
    assert m.publish(evaluate(later), now=later) == "duplicate_or_deferred"
    m.sns.publish.assert_called_once()
    frost["issuedAt"] = later.isoformat()
    assert m.publish(evaluate(later), now=later) == "accepted"
    assert m.publish(evaluate(later), now=later) == "duplicate_or_deferred"
    assert m.sns.publish.call_count == 2
    stored = m.store.table.scan()["Items"][0]
    assert all(slot["delivery"] == "accepted" for slot in stored["signals"].values())
    assert "optin@" not in str(stored)


def test_racing_workers_cannot_both_reserve(services):
    _, m = services
    table = m.store.table
    card = simulate("watch", "en-IN", now=NOW)
    signals = eligible_signals(card, now=NOW)
    # Both workers read the empty table before either conditional write.
    table.get_item = Mock(return_value={})
    first = m.store.reserve("scope", signals, NOW)
    assert first
    assert m.store.reserve("scope", signals, NOW) is None
    m.store.record(first, "accepted")
    assert m.store.reserve("scope", signals, NOW) is None


def test_expiry_during_synthesis_and_unavailable_polly(services):
    s3, _ = services
    c = simulate("watch", "en-IN", now=NOW)
    assert play(c, s3, None)["status"] == "unavailable"
    polly = Mock()
    polly.synthesize_speech.return_value = {"AudioStream": io.BytesIO(MP3)}
    boundary = NOW + timedelta(minutes=30)
    assert (
        play(c, s3, polly, clock=iter([NOW, boundary]).__next__)["status"]
        == "unavailable"
    )
    clipped = play(c, s3, None, clock=lambda: boundary - timedelta(seconds=10))
    assert datetime.fromisoformat(clipped["expiresAt"]) == boundary
    assert c["displayText"]


def test_reject_stale_or_mislabelled_stored_cards(services):
    s3, m = services
    m.sns.publish = Mock()
    for malformed in (None, "tomorrow", (NOW + timedelta(minutes=1)).isoformat()):
        c = simulate("warning", "en-IN", now=NOW)
        c["officialWarning"]["issuedAt"] = malformed
        c["cardId"] = version(c)
        assert play(c, s3, Mock())["status"] == "unavailable"
        assert m.publish(c, test=True, now=NOW) == "suppressed"
    c = simulate("warning", "en-IN", now=NOW)
    c["displayText"] = "Test label removed"
    c["cardId"] = version(c)
    assert m.publish(c, test=True, now=NOW) == "suppressed"
    with pytest.raises(ValueError):
        m.publish(c, test="false", now=NOW)
    m.sns.publish.assert_not_called()


@pytest.mark.parametrize("language", LANGUAGES)
def test_subject_distinguishes_upgrade_and_matches_language(language):
    titles = {}
    for scenario in ("watch", "warning", "upgrade"):
        c = simulate(scenario, language, now=NOW)
        subject, body = message(c, None)
        assert len(subject) < 100 and subject.isprintable()
        assert subject.startswith("[TEST")
        assert body == c["displayText"] and body.startswith(words(language)["test"])
        titles[scenario] = subject
    assert titles["warning"] == titles["upgrade"] != titles["watch"]


@pytest.mark.parametrize("language", LANGUAGES)
def test_regional_subject_keeps_the_test_marker(language):
    card = build_card("kurnool", "groundnut", language, NO_WEATHER, now=NOW)
    live_subject, _ = message(card, None)
    subject, _ = message({**card, "mode": "test"}, None)
    assert subject.startswith("[TEST")
    assert subject.endswith(live_subject)
    assert len(subject) < 100 and subject.isprintable()


def test_saved_weather_does_not_change_valid_official_signal():
    row = {
        "kind": "officialWarning",
        "issuer": "Test",
        "source": "https://mausam.imd.gov.in/test",
        "district": "ludhiana",
        "crop": "potato",
        "reviewed": True,
        "issuedAt": NOW.isoformat(),
        "validFrom": NOW.isoformat(),
        "validUntil": (NOW + timedelta(hours=4)).isoformat(),
    }
    saved = simulate("rate-limit", "en-IN", now=NOW)["forecast"]
    signals = []
    for weather in (saved, NO_WEATHER):
        c = build_card("ludhiana", "potato", "en-IN", weather, now=NOW, records=[row])
        subject, body = message(c, None)
        assert words("en-IN")["warningSubject"] in subject
        assert body == c["displayText"] + "\n\n" + row["source"]
        signals.append(eligible_signals(c, now=NOW))
    assert list(signals[0]) == ["officialWarning"]
    assert signals[0] == signals[1]


def test_invalid_sarvam_audio_is_never_cached(services, monkeypatch):
    s3, _ = services
    c = simulate("watch", "te-IN", now=NOW)
    connection = Mock()
    monkeypatch.setattr(audio, "HTTPSConnection", Mock(return_value=connection))
    response = connection.getresponse.return_value
    response.status = 200
    for payload in (b"{}", b'{"audios":["bad%"]}', b'{"audios":["b3V0YWdl"]}'):
        response.read.return_value = payload
        assert play(c, s3, None, sarvam_key="fake")["status"] == "unavailable"
    assert s3.list_objects_v2(Bucket="pilot-test-only")["KeyCount"] == 0
