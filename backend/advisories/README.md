# Member 2 handoff

The public API stays disabled. These modules are callable by the integration branch. They do not install routes, deploy infrastructure or start scheduled sends.

## Local check

Run from the repository root with Python 3.13 and a virtual environment. Tests use isolated AWS emulation and mocked speech responses.

```sh
python -m pip install -r tests/advisories/requirements.txt
PYTHONPATH=backend python -m pytest -q tests/advisories
PYTHONPATH=backend python - <<'PY'
from datetime import datetime
from advisories.cards import IST, simulate
for language in ("en-IN","hi-IN","te-IN"):
    print(simulate("watch", language, now=datetime.now(IST))["displayText"])
PY
```

## Call boundaries

1. Package advisories/, notifications/, speech/ and content/ as siblings at the Lambda root. Supply the Member 1 forecast result and an aware timestamp to `advisories.cards.build_card(district, crop, language, forecast, now=now)`. Keep the catalogue server-side. See [source checks](../../content/sources/README.md). The card is JSON serialisable. Store the immutable version by cardId for playback and email links.
2. Keep `simulate(scenario, language, now=now)` behind the team's authenticated endpoint. It accepts watch, warning, upgrade, rate-limit or unavailable. It never reads the live catalogue or cache. Preview only unless the authorised team caller explicitly requests a test send. Use a separate test environment and never accept a recipient from a simulation request.
3. Resolve an authorised stored card server-side before calling `speech.audio.playback(card, language=language, s3=s3, bucket=bucket, polly=polly, sarvam_key=key)`. Set the returned audio field. An absent provider or expired card results in text-only playback status. Regenerate from current data if expired. Bind the signed link to the selected card, never persist the URL in the immutable card. Use a private, public-access-blocked S3 bucket with a short lifecycle and permissions for ListBucket (404 on absent keys), GetObject and PutObject. Object keys separate language, mode and content. The signed URL lasts at most five minutes.
4. Use [Kajal neural](https://docs.aws.amazon.com/polly/latest/dg/neural-voices.html) for en-IN and hi-IN. Pass SARVAM_API_KEY from server secrets for [Telugu Bulbul](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api). Only public text goes to synthesis. Do not log raw keys, audio URLs or subscriber addresses.
5. Construct `notifications.email.Mailer` with boto3 sns, a separate delivery table (string key pk), live_topics mapping language codes to distinct standard SNS topics, test_topic and HTTPS base_url. For private testing pass an empty live_topics mapping and None for base_url. Preconfirm a team-only test inbox. Configure SNS with botocore total_max_attempts=1 so ambiguous publishes are not retried by the SDK.
6. Call `mailer.subscribe(email=..., district=..., crop=..., language=...)` on a validated opt-in request. Throttle confirmation requests in the API. SNS confirmation is required and the email unsubscribe link controls opt-out. Provision each language topic exclusively for that language. The frontend must resolve /cards/{cardId} before enabling live email.
7. Call `mailer.publish(card, now=now)` from the trusted worker only. Never publish on reads. Only the authenticated simulation path may pass test=True. A conditional DynamoDB write reserves each signal and language once per topic across workers. SNS owns recipient subscriptions. Standard SNS does not guarantee exactly-once inbox delivery. Retry explicit throttles after 60 seconds, up to three attempts. Inspect uncertain or stalled pending sends manually. Accepted means the service accepted the message. Verify inbox receipt separately.

## Pilot evidence and limitations

On 18 December 2026 both Polly languages generated MP3s in Mumbai, and signed playback and reuse succeeded in a temporary private S3 bucket. The team confirmed receipt of a single simulated English SNS message through a private test topic. Test infrastructure was temporary. Telugu speech has only been exercised with a mocked response. Review translations and pronunciations with fluent speakers before field use. No regional watch is validated for live use.
