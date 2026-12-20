"""Shared live forecast cache. Test scenarios must use a separate store."""

import json
import logging
from datetime import datetime, timedelta
from http.client import HTTPException
from uuid import uuid4

from botocore.exceptions import ClientError

from . import provider

LOG = logging.getLogger(__name__)


# v1 snapshots were labelled before grid coordinates were checked.
def cache_key(district):
    return {"pk": f"live#{district}#forecast-v2"}


KEY = cache_key("ludhiana")
FRESH_FOR = timedelta(minutes=15)
BACKOFF_SECONDS = 60
INVALID = (ValueError, TypeError, KeyError, OverflowError)


def unavailable():
    return {
        "status": "unavailable",
        "point": None,
        "source": None,
        "fetchedAt": None,
        "hours": [],
    }


def read_snapshot(table, now, district="ludhiana"):
    item = table.get_item(Key=cache_key(district), ConsistentRead=True).get("Item", {})
    if "snapshot" not in item:
        return unavailable()
    try:
        data = json.loads(item["snapshot"])
        if (
            data["point"] != provider.point(district)
            or data["source"] != provider.SOURCE
        ):
            raise ValueError("Unexpected cached forecast origin")
        timestamp = datetime.fromisoformat(data["fetchedAt"])
        if timestamp.tzinfo is None or timestamp > now:
            raise ValueError("Invalid retrieval time")
        rows = data["hours"]
        provider.validate_rows(rows, provider.next_hour(timestamp))
        remaining = [row for row in rows if datetime.fromisoformat(row["time"]) > now]
        if not remaining:
            return unavailable()
        fresh = now - timestamp < FRESH_FOR and len(remaining) == 48
        return {
            "status": "fresh" if fresh else "saved",
            "point": provider.point(district),
            "source": provider.SOURCE,
            "fetchedAt": data["fetchedAt"],
            "hours": remaining,
        }
    except INVALID:
        LOG.warning("Invalid cached forecast")
        return unavailable()


def conditional_update(table, district, **kwargs):
    try:
        table.update_item(Key=cache_key(district), **kwargs)
        return True
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return False
        raise


def forecast(
    table, fetch=None, clock=lambda: datetime.now(provider.IST), *, district="ludhiana"
):
    now = clock()
    cached = read_snapshot(table, now, district)
    if cached["status"] == "fresh":
        return cached

    # One caller refreshes. On failure the short lease doubles as retry backoff.
    token = uuid4().hex
    epoch = int(now.timestamp())
    acquired = conditional_update(
        table,
        district,
        UpdateExpression="SET retryAt = :retry, refreshId = :id",
        ConditionExpression="attribute_not_exists(retryAt) OR retryAt <= :now",
        ExpressionAttributeValues={
            ":retry": epoch + BACKOFF_SECONDS,
            ":now": epoch,
            ":id": token,
        },
    )
    if not acquired:
        return read_snapshot(table, clock(), district)

    try:
        raw = fetch() if fetch else provider.fetch(district)
        result = provider.normalize(raw, clock(), district)
    except (OSError, HTTPException, *INVALID) as exc:
        LOG.warning(
            "Weather refresh failed: %s %s",
            type(exc).__name__,
            getattr(exc, "code", ""),
        )
        return read_snapshot(table, clock(), district)

    # An expired lease holder cannot overwrite the next writer's snapshot.
    saved = conditional_update(
        table,
        district,
        UpdateExpression="SET #data = :snapshot, fetchedAt = :at REMOVE refreshId",
        ConditionExpression="refreshId = :id",
        ExpressionAttributeNames={"#data": "snapshot"},
        ExpressionAttributeValues={
            ":snapshot": json.dumps(result, allow_nan=False),
            ":at": result["fetchedAt"],
            ":id": token,
        },
    )
    return result if saved else read_snapshot(table, clock(), district)
