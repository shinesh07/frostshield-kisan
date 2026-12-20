"""API Gateway HTTP API v2 Lambda entry point."""

import json
import logging
import os
import re
from datetime import datetime
from functools import lru_cache
from uuid import uuid4

import boto3
from advisories.cards import IST, LANGUAGES, build_card
from advisories.regions import DISTRICTS, supported
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from weather.service import KEY, forecast


@lru_cache(maxsize=1)
def weather_table():
    name = os.getenv("WEATHER_TABLE_NAME")
    if not name:
        raise RuntimeError("Missing table configuration")
    config = Config(
        connect_timeout=1, read_timeout=2, retries={"total_max_attempts": 2}
    )
    return boto3.resource("dynamodb", config=config).Table(name)


def response(status, body):
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json", "cache-control": "no-store"},
        "body": json.dumps(body, allow_nan=False),
    }


def handler(event, context):
    request = event.get("requestContext", {})
    request_id = getattr(context, "aws_request_id", None) or uuid4().hex
    path = request.get("http", {}).get("path", event.get("rawPath"))
    method = request.get("http", {}).get("method")

    def error(status, code, message):
        return response(
            status, {"code": code, "message": message, "requestId": request_id}
        )

    if method != "GET" or path not in ("/api/forecast", "/api/health", "/api/advisory"):
        return error(404, "NOT_FOUND", "Unknown route.")
    query = event.get("queryStringParameters") or {}
    if path in ("/api/forecast", "/api/advisory"):
        district = query.get("district")
        if not isinstance(district, str) or not re.fullmatch(
            r"[a-z0-9-]{1,64}", district
        ):
            return error(400, "INVALID_DISTRICT", "Provide a lowercase district slug.")
        if path == "/api/forecast" and district not in DISTRICTS:
            return error(404, "UNSUPPORTED_DISTRICT", "Forecast point not covered yet.")
    if path == "/api/advisory":
        crop = query.get("crop")
        language = query.get("language")
        if (
            not isinstance(crop, str)
            or not re.fullmatch(r"[a-z0-9-]{1,64}", crop)
            or language not in LANGUAGES
        ):
            return error(400, "INVALID_SELECTION", "Check crop and language.")
        weather = None
        if supported(district, crop):
            try:
                weather = forecast(weather_table(), district=district)
            except (BotoCoreError, ClientError, RuntimeError) as exc:
                # Storage and forecast failures must not silence an official bulletin.
                logging.getLogger(__name__).warning(
                    "Weather unavailable: %s", type(exc).__name__
                )
        card = build_card(district, crop, language, weather, now=datetime.now(IST))
        card["requestId"] = request_id
        return response(200, card)

    try:
        table = weather_table()
        if path == "/api/health":
            table.get_item(Key=KEY, ProjectionExpression="pk")
            return response(200, {"status": "ok", "requestId": request_id})
        return response(200, forecast(table, district=district))
    except (BotoCoreError, ClientError, RuntimeError) as exc:
        logging.getLogger(__name__).error(
            "Weather storage failure: %s", type(exc).__name__
        )
        if path == "/api/health":
            return response(200, {"status": "degraded", "requestId": request_id})
        return error(503, "SERVICE_UNAVAILABLE", "Weather storage is unavailable.")
