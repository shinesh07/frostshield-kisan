# Member 2 handoff

These Python modules evaluate a Ludhiana potato card, generate speech and handle email. The [combined preview](../../README.md#try-the-combined-review-branch) connects the advisory read only. Member 1 coordinates private delivery routes, secrets, storage and the scheduled job. They remain separate from the public simulation.

## Run locally

From the repository root with Python 3.13, run the following commands. The tests use Moto for AWS services and simulated speech responses. They require no account, key or mailbox.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r tests/advisories/requirements.txt
PYTHONPATH=backend .venv/bin/python -m pytest -q tests/advisories
```

Reproduce the exact time used by the three watch recordings. This reads local files and formats a preview. It makes no network calls.

```sh
PYTHONPATH=backend .venv/bin/python - <<'PY'
from datetime import datetime
from advisories.cards import IST, LANGUAGES, simulate
from notifications.email import message
at = datetime(2026, 12, 18, 21, 0, tzinfo=IST)
for language in LANGUAGES:
    card = simulate("watch", language, now=at)
    subject, body = message(card, None)
    assert body == card["displayText"]
    print(subject, body, sep="\n")
PY
```

## API integration

- For a delivery worker, package `advisories/`, `notifications/`, `speech/` and `content/` as siblings at the Lambda root or point FROST_CONTENT_ROOT at a mounted catalogue. Call `advisories.cards.build_card(district, crop, language, forecast, now=now)` with the validated forecast or an unavailable result and an aware time. The server owns the [source catalogue and review process](../../content/sources/README.md). No client supplies bulletin records. A missing forecast cannot remove a current official warning.
- Store the server-generated card by immutable `cardId`. Resolve that record and check the requested language and mode before playback. Store neither signed URLs nor credentials in the immutable card. Reads, refreshes and language changes have no email side effects.
- Protect `simulate(scenario, language, now=now)` with team authentication. The scenarios are `watch`, `upgrade`, `warning` during a weather outage, `rate-limit` with saved weather, and `unavailable`. No live rule generates a watch. Only an explicit boolean `sendTestEmail: true` on this protected path should call the test publisher. Never take an address or topic from a simulation request.
- Rebuild the current card at job time. Use `advisories.validity.eligible_signals(card, now=now)` to inspect active alert versions. Refresh a stale card before retrying. A status change in weather alone cannot create an alert version.

## Private audio

Pass the stored card to `speech.audio.playback(card, language=language, s3=s3, bucket=bucket, polly=polly, sarvam_key=key)`. Return the resulting audio field alongside the readable card. Missing configuration, invalid media, an expired version or a failed request leaves the text available.

Use [Polly Kajal neural](https://docs.aws.amazon.com/polly/latest/dg/neural-voices.html) for English and Hindi. The adapter substitutes a comma for the middle-dot separator that the recorded voice pronounces aloud. Telugu uses [Sarvam Bulbul v3](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api) with a server-side `SARVAM_API_KEY`. Send only the public script to a provider.

Block public S3 access, set a short lifecycle and scope ListBucket, GetObject and PutObject to the speech prefix. Cache keys include renderer version, mode, language and card version. [Signed links](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) last at most five minutes, clipped to the earliest applicable expiry. Never log links or secrets.

## Email and delivery records

Construct the publisher from server configuration. Set `live_topics={}` in the private test environment. In a live environment, map `en-IN`, `hi-IN` and `te-IN` to three distinct standard email-only topics. The team topic must be separate. Leave `base_url` unset until the client can resolve `/cards/{cardId}`. Live emails still include the official source links.

```python
from botocore.config import Config
from notifications.email import Mailer

sns = session.client("sns", config=Config(retries={"total_max_attempts": 1}))
mailer = Mailer(
    sns=sns,
    table=delivery_table,
    live_topics=live_topics,
    test_topic=test_topic_arn,
    test_inbox=confirmed_team_address,
)
```

- Use `mailer.subscribe(email=..., district=..., crop=..., language=...)` only on a throttled opt-in. [SNS handles confirmation and unsubscribe](https://docs.aws.amazon.com/sns/latest/dg/sns-email-notifications.html). The API returns confirmation requested. Grant Subscribe only on the live topics.
- Grant the worker Publish and [ListSubscriptionsByTopic](https://docs.aws.amazon.com/sns/latest/api/API_ListSubscriptionsByTopic.html) on the appropriate topics. The test publisher checks every page for a single confirmed team address. An absent or mismatched inbox suppresses the send. Restrict changes to test-topic membership with IAM because enumeration and publication are separate calls. Never log addresses.
- The trusted worker calls `mailer.publish(card, now=now)`. Only a protected simulation may supply `test=True`. The default store needs GetItem and PutItem on a DynamoDB table with string partition key `pk`. A conditional revision reserves all new hazard versions in one write per mode, language and topic. This is a topic broadcast. SNS handles subscriber membership. The application cannot guarantee exactly one receipt per person.
- To supply Member 1's storage adapter, pass `store=` in place of `table=`. Its `reserve(scope, signals, now)` returns an opaque reservation or None on a lost race or duplicate. Its `record(reservation, status)` persists the result and returns the final status. The mailer owns these calls. Do not reserve twice.

| Result | Worker action |
| --- | --- |
| `accepted` | SNS accepted a publication. Confirm inbox receipt separately. |
| `suppressed`, `duplicate_or_deferred` | No publication. Check eligibility, consent or the existing reservation. |
| `audience_unavailable` | Subscription lookup failed before reservation. Recheck on the next run. |
| `retry`, `failed` | Retry explicit throttles after 60 seconds while eligible. Stop after three attempts. |
| `review`, stalled `pending` | Reconcile manually. An ambiguous timeout or crash can occur after SNS accepts a message. |

## Verification on 19 December 2026

The watch text at 21:00 IST on 18 December matched the three transcripts in `app-integration` revision `b665b32` and the three generated test emails. Chrome played all three existing recordings. The connected client accepted 48 hours from a local Open-Meteo fetch through `weather-api` revision `d11bc38`. With an isolated synthetic warning and no weather, the mobile client displayed the issuer, source and script in all three languages even when audio failed. These checks used local responses.

The public simulation currently supplies weather in its warning scenario and uses short email previews outside the watch scenario. For an outage demonstration use the protected backend warning scenario. Regenerate the English and Hindi recordings after provider access is available to remove the spoken separator. Keep the test label.

The team previously reported a private SNS receipt and Polly playback on 18 December. This revision used emulated AWS and mocked speech services. Deployment, a fresh test-inbox receipt, provider pronunciation and fluent-speaker approval remain unverified. Codex assisted with the source review, code and tests.
