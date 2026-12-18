"""API Gateway HTTP API v2 Lambda entry point."""

import json
import logging
import os
import re
from functools import lru_cache
from uuid import uuid4

import boto3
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

    if method != "GET" or path not in ("/api/forecast", "/api/health"):
        return error(404, "NOT_FOUND", "Unknown route.")
    if path == "/api/forecast":
        district = (event.get("queryStringParameters") or {}).get("district")
        if not isinstance(district, str) or not re.fullmatch(
            r"[a-z0-9-]{1,64}", district
        ):
            return error(400, "INVALID_DISTRICT", "Provide a lowercase district slug.")
        if district != "ludhiana":
            return error(404, "UNSUPPORTED_DISTRICT", "Forecast point not covered yet.")

    try:
        table = weather_table()
        if path == "/api/health":
            table.get_item(Key=KEY, ProjectionExpression="pk")
            return response(200, {"status": "ok", "requestId": request_id})
        return response(200, forecast(table))
    except (BotoCoreError, ClientError, RuntimeError) as exc:
        logging.getLogger(__name__).error(
            "Weather storage failure: %s", type(exc).__name__
        )
        if path == "/api/health":
            return response(200, {"status": "degraded", "requestId": request_id})
        return error(503, "SERVICE_UNAVAILABLE", "Weather storage is unavailable.")
