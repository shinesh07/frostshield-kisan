"""One standard topic per live language. An isolated, preconfirmed team topic for tests."""

import hashlib
import re
from uuid import uuid4

from advisories.cards import KINDS, LANGUAGES, words
from advisories.regions import CROPS, DISTRICTS, supported
from advisories.validity import eligible_signals
from botocore.exceptions import BotoCoreError, ClientError

from .delivery import DynamoDeliveryStore


def subscribe(sns, live_topics, *, email, language, district, crop):
    if not supported(district, crop) or language not in LANGUAGES:
        raise ValueError("Unsupported selection")
    if (
        not isinstance(email, str)
        or len(email) > 254
        or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email)
    ):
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
    title = "subject"
    if card["officialWarning"]["status"] == "current":
        title = "warningSubject"
    elif card["watch"]:
        title = "watchSubject"
    elif card["lateBlightAdvisory"]["status"] == "current":
        title = "blightSubject"
    subject = prefix + "FrostShield · " + labels[title]
    if (card["district"], card["crop"]) != ("ludhiana", "potato"):
        i = LANGUAGES.index(card["language"])
        subject = f"FrostShield · {DISTRICTS[card['district']]['name'][i]} · {CROPS[card['crop']][i]}"
    lines = [card["displayText"]]
    if card["mode"] == "test":
        return subject, lines[0]
    for k in KINDS:
        if card[k]["status"] == "current":
            lines.append(card[k]["source"])
    if base_url:
        lines.append(base_url.rstrip("/") + "/cards/" + card["cardId"])
    return subject, "\n\n".join(lines)


def confirmed_audience(sns, topic, *, test, inbox):
    """SNS enforces confirmation at delivery. Never consume an alert for an
    empty topic, or send a simulation through a topic with an unexpected member.
    """
    if test and not inbox:
        return False
    count = 0
    pages = sns.get_paginator("list_subscriptions_by_topic").paginate(TopicArn=topic)
    for page in pages:
        for sub in page["Subscriptions"]:
            if sub["Protocol"] != "email" or sub["TopicArn"] != topic:
                return False
            if test and sub["Endpoint"] != inbox:
                return False
            if sub["SubscriptionArn"].startswith(topic + ":"):
                count += 1
    return count == 1 if test else count > 0


class Mailer:
    def __init__(
        self,
        *,
        sns,
        table=None,
        store=None,
        live_topics,
        test_topic,
        base_url=None,
        test_inbox=None,
    ):
        if (table is None) == (store is None):
            raise ValueError("Supply one delivery store or table")
        if live_topics and (
            set(live_topics) != set(LANGUAGES)
            or len({*live_topics.values(), test_topic}) != 4
        ):
            raise ValueError("Use separate test and language topics")
        if base_url and not re.fullmatch(
            r"https://[A-Za-z0-9.-]+(/[-A-Za-z0-9_/]*)?", base_url
        ):
            raise ValueError("Use the configured HTTPS app origin")
        self.sns = sns
        self.store = DynamoDeliveryStore(table) if store is None else store
        self.test_inbox = test_inbox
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
        if type(test) is not bool or card["mode"] != ("test" if test else "live"):
            raise ValueError("Mode mismatch")
        signals = eligible_signals(card, now=now)
        if not signals:
            return "suppressed"
        topic = self.test if test else self.live[card["language"]]
        try:
            confirmed = confirmed_audience(
                self.sns, topic, test=test, inbox=self.test_inbox
            )
        except (BotoCoreError, ClientError):
            # No publication was attempted. A later job can recheck consent.
            return "audience_unavailable"
        if not confirmed:
            return "suppressed"
        audience = hashlib.sha256(topic.encode()).hexdigest()
        scope = f"mail#{card['mode']}#{card['language']}#{audience}"
        subject, body = message(card, self.base_url)
        reservation = self.store.reserve(scope, signals, now)
        if reservation is None:
            return "duplicate_or_deferred"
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
        return self.store.record(reservation, status)
