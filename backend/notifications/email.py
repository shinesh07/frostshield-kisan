"""One standard topic per live language. An isolated, preconfirmed team topic for tests."""

import hashlib
import json
import re
from uuid import uuid4

from advisories.cards import KINDS, LANGUAGES, words
from advisories.validity import deadline
from botocore.exceptions import BotoCoreError, ClientError


def subscribe(sns, live_topics, *, email, language, district, crop):
    if (district, crop) != ("ludhiana", "potato") or language not in LANGUAGES:
        raise ValueError("Unsupported selection")
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise ValueError("Invalid email address")
    sns.subscribe(TopicArn=live_topics[language], Protocol="email", Endpoint=email)
    return {"status": "confirmation_requested", "requestId": uuid4().hex}


def message(card, base_url):
    labels = words(card["language"])
    prefix = ""
    if card["mode"] == "test":
        prefix = (
            "[TEST] " if labels["label"] == "TEST" else f"[TEST · {labels['label']}] "
        )
    subject = prefix + "FrostShield · " + labels["subject"]
    lines = [card["displayText"]]
    if card["mode"] == "test":
        return subject, lines[0]
    for k in KINDS:
        if card[k]["status"] == "current":
            lines.append(card[k]["source"])
    lines.append(base_url.rstrip("/") + "/cards/" + card["cardId"])
    return subject, "\n\n".join(lines)


def signal_id(card):
    # Forecast refreshes and request IDs must not send the same bulletin again.
    signals = [card[k] for k in KINDS if card[k]["status"] == "current"]
    if not signals and card["watch"]:
        signals.append(card["watch"])
    if not signals:
        return None
    return hashlib.sha256(json.dumps(signals, sort_keys=True).encode()).hexdigest()


class Mailer:
    def __init__(self, *, sns, table, live_topics, test_topic, base_url):
        if live_topics and (
            set(live_topics) != set(LANGUAGES)
            or len({*live_topics.values(), test_topic}) != 4
        ):
            raise ValueError("Use separate test and language topics")
        if live_topics and not re.fullmatch(
            r"https://[A-Za-z0-9.-]+(/[-A-Za-z0-9_/]*)?", base_url
        ):
            raise ValueError("Use the configured HTTPS app origin")
        self.sns = sns
        self.table = table
        self.live = dict(live_topics)
        if not test_topic:
            raise ValueError("Missing test topic")
        self.test = test_topic
        self.base_url = base_url

    def subscribe(self, **params):
        if not self.live:
            raise ValueError("Live subscriptions disabled")
        return subscribe(self.sns, self.live, **params)

    def publish(self, card, *, now, test=False):
        """Call only from the scheduled worker or authenticated simulation handler."""
        if not test and not self.live:
            raise ValueError("Live delivery disabled")
        if card["mode"] != ("test" if test else "live"):
            raise ValueError("Mode mismatch")
        signal = signal_id(card)
        if not signal or deadline(card, now) is None:
            return "suppressed"
        topic = self.test if test else self.live[card["language"]]
        pk = f"mail#{card['mode']}#{card['language']}#{signal}"
        subject, body = message(card, self.base_url)
        try:
            self.table.update_item(
                Key={"pk": pk},
                UpdateExpression="SET delivery=:pending, attempts=if_not_exists(attempts,:zero)+:one, retryAt=:next",
                ConditionExpression="attribute_not_exists(pk) OR (delivery=:retry AND attempts < :max AND retryAt <= :now)",
                ExpressionAttributeValues={
                    ":pending": "pending",
                    ":zero": 0,
                    ":one": 1,
                    ":retry": "retry",
                    ":max": 3,
                    ":now": int(now.timestamp()),
                    ":next": int(now.timestamp()) + 60,
                },
            )
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                return "duplicate_or_deferred"
            raise
        # SNS standard publishes are not transactional. Do not replay an ambiguous timeout.
        try:
            self.sns.publish(TopicArn=topic, Subject=subject, Message=body)
            status = "accepted"
        except ClientError as exc:
            status = (
                "retry"
                if exc.response["Error"]["Code"]
                in ("Throttled", "Throttling", "ThrottlingException")
                else "review"
            )
        except BotoCoreError:
            status = "review"
        self.table.update_item(
            Key={"pk": pk},
            UpdateExpression="SET delivery=:status",
            ExpressionAttributeValues={":status": status},
        )
        return status
