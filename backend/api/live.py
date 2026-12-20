"""Public pilot delivery. No client-provided text, topics or alerts."""

import hashlib
import json
import logging
import os
import re
from datetime import datetime
from uuid import uuid4

import boto3
from advisories.cards import CONTENT, IST, LANGUAGES, build_card
from advisories.regions import CROPS, DISTRICTS, supported
from advisories.validity import eligible_signals
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from notifications.email import Mailer, subscribe
from speech.audio import playback
from weather.service import read_snapshot

from api.handler import response, weather_table

CONFIG = Config(connect_timeout=2, read_timeout=6, retries={"total_max_attempts": 1})


def topics(district="ludhiana", crop="potato"):
    if not supported(district, crop):
        raise ValueError("Unknown selection")
    if (district, crop) != ("ludhiana", "potato"):
        prefix = os.environ["REGIONAL_PREFIX"]
        return {lang: f"{prefix}{district}-{crop}-{lang}" for lang in LANGUAGES}

    return {lang: os.environ["TOPIC_" + lang[:2].upper()] for lang in LANGUAGES}


def allowance(scope, cap, now):
    """Atomic daily attempt budget, with short-lived pseudonymous keys."""
    table = boto3.resource("dynamodb", config=CONFIG).Table(os.environ["LIMIT_TABLE"])
    digest = hashlib.sha256(f"{now.date()}:{scope}".encode()).hexdigest()
    try:
        table.update_item(
            Key={"pk": digest},
            UpdateExpression="SET expiresAt = :end ADD attempts :one",
            ConditionExpression="attribute_not_exists(attempts) OR attempts < :cap",
            ExpressionAttributeValues={
                ":one": 1,
                ":cap": cap,
                ":end": int(now.timestamp()) + 86400,
            },
        )
        return True
    except ClientError as exc:
        if exc.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        return False


def current(language, now, district="ludhiana", crop="potato"):
    snapshot = read_snapshot(weather_table(), now, district)
    return build_card(district, crop, language, snapshot, now=now)


def render(card, now):
    def permit():
        return allowance("voice:" + card["cardId"], 3, now) and allowance(
            "voice", 60, now
        )

    def secret():
        return boto3.client("ssm", config=CONFIG).get_parameter(
            Name="/frostshield/live/sarvam", WithDecryption=True
        )["Parameter"]["Value"]

    return playback(
        card,
        language=card["language"],
        bucket=os.environ["VOICE_BUCKET"],
        # Sign against the bucket region, including during global DNS propagation.
        s3=boto3.client(
            "s3",
            endpoint_url=f"https://s3.{os.environ['AWS_REGION']}.amazonaws.com",
            config=CONFIG.merge(
                Config(signature_version="s3v4", s3={"addressing_style": "virtual"})
            ),
        ),
        polly=boto3.client("polly", config=CONFIG),
        permit=permit,
        load_key=secret,
    )


def handler(event, context):
    http = event.get("requestContext", {}).get("http", {})
    route = (http.get("method"), http.get("path"))
    now = datetime.now(IST)

    def error(status, code):
        return response(
            status,
            {
                "code": code,
                "message": "Request could not be completed.",
                "requestId": getattr(context, "aws_request_id", None) or uuid4().hex,
            },
        )

    try:
        if route == ("GET", "/api/audio"):
            query = event.get("queryStringParameters") or {}
            language = query.get("language")
            district = query.get("district", "ludhiana")
            crop = query.get("crop", "potato")
            if language not in LANGUAGES or not supported(district, crop):
                return error(400, "INVALID_SELECTION")
            card = current(language, now, district, crop)
            if card["cardId"] != query.get("cardId"):
                return error(404, "UNKNOWN_CARD")
            return response(200, render(card, now))
        if route != ("POST", "/api/subscribe"):
            return error(404, "NOT_FOUND")
        headers = event.get("headers") or {}
        if headers.get("origin") != os.environ["WEB_ORIGIN"]:
            return error(403, "FORBIDDEN")
        body = event.get("body") or ""
        if (
            len(body) > 1024
            or event.get("isBase64Encoded")
            or headers.get("content-type", "").split(";")[0] != "application/json"
        ):
            return error(400, "INVALID_REQUEST")
        data = json.loads(body)
        if not isinstance(data, dict) or set(data) != {
            "email",
            "language",
            "district",
            "crop",
        }:
            return error(400, "INVALID_REQUEST")
        address = data["email"]
        ip = http.get("sourceIp")
        if (
            not ip
            or data["language"] not in LANGUAGES
            or not supported(data["district"], data["crop"])
            or not isinstance(address, str)
            or len(address) > 254
            or not re.fullmatch(
                r"[a-zA-Z0-9._%+'-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", address
            )
        ):
            return error(400, "INVALID_SELECTION")
        if not (
            allowance("ip:" + ip, 3, now)
            and allowance("address:" + address.lower(), 1, now)
            and allowance("confirm", 20, now)
        ):
            return error(429, "RATE_LIMITED")
        sns = boto3.client("sns", config=CONFIG)
        channels = topics(data["district"], data["crop"])
        if (data["district"], data["crop"]) != ("ludhiana", "potato"):
            # Create only the requested, allowlisted topic, after all quotas pass.
            arn = channels[data["language"]]
            if sns.create_topic(Name=arn.split(":")[-1])["TopicArn"] != arn:
                raise RuntimeError("Topic mismatch")
        return response(202, subscribe(sns, channels, **data))
    except (ValueError, RecursionError):
        return error(400, "INVALID_REQUEST")
    except (BotoCoreError, ClientError, KeyError, RuntimeError) as exc:
        logging.getLogger(__name__).warning(
            "Delivery unavailable (%s)", type(exc).__name__
        )
        return error(503, "SERVICE_UNAVAILABLE")


def scheduled(event, context):
    """Scheduled invocation only. Re-evaluate the reviewed catalogue, never event data."""
    now = datetime.now(IST)
    result = {}
    sns = boto3.client("sns", config=CONFIG)
    for district in DISTRICTS:
        if not (CONTENT / "advisories" / f"{district}.json").is_file():
            continue
        snapshot = read_snapshot(weather_table(), now, district)
        for crop in CROPS:
            first = build_card(district, crop, "en-IN", snapshot, now=now)
            if not eligible_signals(first, now=now):
                continue
            sender = Mailer(
                sns=sns,
                table=weather_table(),
                live_topics=topics(district, crop),
                test_topic="disabled",
            )
            for lang in LANGUAGES:
                card = build_card(district, crop, lang, snapshot, now=now)
                result[f"{district}/{crop}/{lang}"] = sender.publish(card, now=now)
    logging.getLogger(__name__).info("Regional delivery statuses %s", result)
    return result
