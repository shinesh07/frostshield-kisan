import base64
import io
import json
from datetime import datetime, timedelta
from unittest.mock import Mock

import boto3
import pytest
from advisories.cards import IST, LANGUAGES, NO_WEATHER, build_card, simulate, words
from botocore.exceptions import ClientError, ReadTimeoutError
from moto import mock_aws
from notifications.email import Mailer
from speech import audio

NOW = datetime(2026, 12, 18, 20, 30, tzinfo=IST)
MP3 = b"ID3-synthetic-test-data"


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
            Text=c["displayText"],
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
    sub = m.sns.list_subscriptions()["Subscriptions"][0]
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
    assert not m.sns.list_subscriptions()["Subscriptions"]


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
        assert outcome == ("retry" if i < 3 else "duplicate_or_deferred")
    assert m.sns.publish.call_count == 3


def test_private_only_mode(services):
    _, m = services
    private = Mailer(
        sns=m.sns, table=m.table, live_topics={}, test_topic=m.test, base_url=None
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
