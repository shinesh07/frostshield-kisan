"""Conditional reservation for a single language topic and delivery mode."""

from uuid import uuid4

from advisories.cards import instant
from botocore.exceptions import ClientError


class DynamoDeliveryStore:
    """Keep the most recent issue per hazard in one bounded, atomic record.

    One email may contain two current bulletins. Expiry of either must never
    trigger a second send for the other. A pending publish needs reconciliation
    if its worker dies, since SNS standard topics have no idempotency token.
    """

    def __init__(self, table):
        self.table = table

    def reserve(self, scope, signals, now):
        previous = self.table.get_item(Key={"pk": scope}, ConsistentRead=True).get(
            "Item", {}
        )
        slots = previous.get("signals", {})
        if any(s["delivery"] == "pending" for s in slots.values()):
            return None
        pending = []
        for kind, signal in signals.items():
            if (
                kind == "watch"
                and "officialWarning" in slots
                and instant(slots["officialWarning"]["validUntil"]) > now
            ):
                continue
            last = slots.get(kind)
            attempts = 0
            if last:
                if instant(last["issuedAt"]) > instant(signal["issuedAt"]):
                    continue
                if last["version"] == signal["version"]:
                    if last["delivery"] != "retry" or last["retryAt"] > now.timestamp():
                        continue
                    attempts = int(last["attempts"])
                    if attempts >= 3:
                        continue
            pending.append(kind)
            slots[kind] = dict(
                signal,
                delivery="pending",
                attempts=attempts + 1,
                retryAt=int(now.timestamp()) + 60,
            )
        if not pending:
            return None
        item = {"pk": scope, "revision": uuid4().hex, "signals": slots}
        condition = {"ConditionExpression": "attribute_not_exists(pk)"}
        if previous:
            condition = {
                "ConditionExpression": "revision = :old",
                "ExpressionAttributeValues": {":old": previous["revision"]},
            }
        try:
            self.table.put_item(Item=item, **condition)
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                return None
            raise
        return item, pending

    def record(self, reservation, status):
        item, pending = reservation
        results = set()
        for kind in pending:
            slot = item["signals"][kind]
            exhausted = status == "retry" and slot["attempts"] >= 3
            slot["delivery"] = "failed" if exhausted else status
            results.add(slot["delivery"])
        old = item["revision"]
        item["revision"] = uuid4().hex
        self.table.put_item(
            Item=item,
            ConditionExpression="revision = :old",
            ExpressionAttributeValues={":old": old},
        )
        return "retry" if "retry" in results else results.pop()
