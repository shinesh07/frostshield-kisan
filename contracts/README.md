# Shared API agreement · v0.2.0

[OpenAPI 3.1](openapi.yaml) defines six planned operations. [JSON Schemas](schemas/) define reusable response shapes. Resolve relative references from the file containing them. The public API exposes five operations. Simulation stays client-side.

## How to work independently

- **Member 1** — implement against forecast.json and card.json in schemas. Own the API and storage boundaries. Keep the shared examples stable for both consumers.
- **Member 2** — return watch, officialWarning, lateBlightAdvisory, displayText and audio according to card.json. The notification job should use the same evaluated facts as the card.
- **Member 3** — load example files as static mock responses. Use the card for the initial view, with audio refresh by cardId if needed. Keep the test label visible. No AWS credentials or API keys are needed to read fixtures.

## Operations

| Method and path | Required inputs | Expected outcome |
| --- | --- | --- |
| GET /api/forecast | district | Hourly weather or explicit unavailable state |
| GET /api/advisory | district, crop, language | Full card, including unsupported selections |
| GET /api/audio | cardId, language, district, crop (defaults to ludhiana and potato for legacy clients) | Playback link with expiry, pending, or unavailable |
| POST /api/subscribe | email, district, crop, language | HTTP 202 confirmation requested. The user must confirm via SNS |
| POST /api/simulate | team bearer token, scenario, language, sendTestEmail | Isolated test card. Use false for preview. Only the server-configured test inbox may receive mail |
| GET /api/health | None | ok or degraded without infrastructure details |

Use lowercase district and crop slugs. Select a district and crop from the [regional catalogue](../content/coverage.json). The state is inferred from the district. Use en-IN, hi-IN or te-IN. Example read request:

```text
GET /api/advisory?district=ludhiana&crop=potato&language=te-IN
```

Successful reads return HTTP 200. Well-formed unsupported card selections return 200 with coverage set to unsupported, no alert data, and no subscription controls. For invalid input use 400, for missing or insufficient team credentials 401 or 403, for unknown cards or unsupported forecast points 404, for throttling 429 and for service failure 503. Errors include code, message and requestId. Missing weather alone is a card state rather than a transport error.

## Field semantics

- **requestId** traces one call. **cardId** identifies one immutable card version, language and mode. On a language change, fetch a new card and discard responses for the old selection.
- **forecast** carries up to 48 consecutive hourly values. Use ISO 8601 timestamps with explicit offsets and display in Asia/Kolkata. Celsius, km/h and percentages are encoded in field names. Check units, ordering, duplicates, horizon and gaps in the producing service.
- **saved** preserves fetchedAt and only unexpired forecast hours. If no usable hours remain return unavailable. No new forecast watch or outdated speech from fallback data.
- **watch** is a FrostShield calculation. Only validated regional criteria may produce a live watch. **officialWarning** is a separate sourced signal and takes priority. **lateBlightAdvisory** only carries verified official potato guidance. Absence of a bulletin gives no assurance of safety.
- **audio** is ready only with a nonexpired playback URL for the same language, content and mode. If playback fails, keep text visible. Never expose provider keys.
- Reads never send mail. The scheduled job checks validity and suppresses duplicate deliveries by recipient, alert version and mode. An official upgrade can send once. Respect opt-out. Keep simulations isolated from live topics, records and caches. Reject non-test responses from the simulation entry point.
- The client must never hold the team test token in a public bundle. Authorised staff can use a private test client. Display the test label on every simulated surface.

## Fixture index

All fixture data is fictional, including issuers, dates and URLs. The time reference is 19 December 2026 at 18:30 IST. Short three-hour sequences are for display tests only. Never use them to assess field conditions, trigger real mail or claim forecast performance. The .invalid URLs deliberately do not play audio or link to bulletins.

| Card examples | State |
| --- | --- |
| [fresh](examples/fresh.json), [hindi](examples/hindi.json), [telugu](examples/telugu.json) | Fresh weather, three languages |
| [saved](examples/saved.json), [unavailable](examples/unavailable.json) | Provider failure with and without usable cache |
| [watch](examples/watch.json), [warning](examples/warning.json), [upgrade](examples/upgrade.json) | Simulated watch, warning during outage, both signals |
| [expired](examples/expired.json), [unsupported](examples/unsupported.json) | Expired bulletin and unsupported crop |

[Forecast](examples/forecast.json) and [audio](examples/audio.json) are standalone responses. Change the schema, its examples and this guide together on the contract branch. Have both consumers check breaking changes before merging.
