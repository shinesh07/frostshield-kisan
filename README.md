# FrostShield Kisan

**[Live pilot](https://demo.d3bdd5zol5ixd0.amplifyapp.com/)** · [Simulation](https://demo.d3bdd5zol5ixd0.amplifyapp.com/?mode=demo) · [Architecture](docs/architecture/pilot.svg) · [Verification](docs/verification.md) · [Submission writeup](docs/submission.md)

Choose a state, district and crop to see the next 48 hours of weather in English, Hindi or Telugu. The site remembers your district and crop on this device. Changing state selects its first district. Check the district before saving a card or requesting emails.

![Live Kurnool groundnut outlook](docs/screenshots/regional.png)

## Regional coverage

| State | Districts |
| --- | --- |
| Punjab | Ludhiana, Jalandhar |
| Haryana | Karnal, Hisar |
| Uttar Pradesh | Agra, Meerut |
| Telangana | Karimnagar, Nizamabad |
| Andhra Pradesh | Guntur, Kurnool |

All ten districts support potato, wheat, mustard, chickpea, tomato, peas, paddy and groundnut. A district uses one representative weather point for all eight crops. The selected crop determines which reviewed notices can appear, what is read aloud, and the email audience. The late-blight panel applies only to potato. Coverage does not mean a crop is locally recommended or has a current verified notice.

[Telugu mobile view](docs/screenshots/regional-te.png) · [District coordinates and translations](content/coverage.json)

## Four-page review

This branch adds four linked pages. The Amplify links above point to the existing release. Start the local connected preview below to try the new pages with current weather. The simulation works without AWS credentials or a weather connection.

| Local page | What to try |
| --- | --- |
| [Overview](http://127.0.0.1:5195/) | Select a field, check the overnight low, then play the hourly time-lapse. |
| [Forecast](http://127.0.0.1:5195/forecast/) | Select a date, turn on **Night only**, then tap the lowest or highest temperature to jump to that hour. The CSV contains the visible rows, field, source and times in IST. |
| [Advisories](http://127.0.0.1:5195/advisories/) | Check publication and validity details when available, open the IMD district bulletin or save a copy. Potato late blight appears only for potato. |
| [Field guide](http://127.0.0.1:5195/guide/) | Read the watch and warning explanation and use the checklist. This page opens without an advisory API request. |

Links preserve the language and field. Live links include the district and crop. Simulation links keep the chosen scenario separate. The guide checklist stores only the checked items and IST date for the current browser tab. An offline reload of any page opens the last saved card when available.

[Overview](docs/screenshots/home.png) · [Hourly table](docs/screenshots/forecast.png) · [Mobile forecast](docs/screenshots/forecast-mobile.png) · [Notices](docs/screenshots/advisories.png) · [Illustrated guide](docs/screenshots/guide.png)

## Try the redesigned demo

Open the Amplify simulation above. Press **Time-lapse** in the temperature panel to follow the field from night through dawn. Tap or drag on the curve to pause and inspect a specific hour. The circular arrow beside the temperature returns to the overnight low. The illustration changes with the selected hour in IST. Official notices retain their own validity.

To try [Save for offline](frontend/OFFLINE.md) on Amplify, save the watch, disconnect in Chrome and reload. The mock watch includes English, Hindi and Telugu recordings. Reconnect to check for changes. The lowest remaining hourly air temperature between 18:00 and 06:00 IST is a forecast summary. It never triggers a frost warning.

## Local connected preview

For a real forecast, start in the repository root with Python 3.13 and Node 22.22.3 or compatible.

```sh
npm ci --prefix frontend
python3.13 -m venv .venv
.venv/bin/python -m pip install -r tests/backend/requirements.txt -r tests/advisories/requirements.txt
PYTHONPATH=backend .venv/bin/python scripts/connected.py
```

Open [the local preview](http://127.0.0.1:5195/). It runs the Lambda handler locally, fetches Open-Meteo and uses a temporary Moto DynamoDB table. No AWS account is needed. It reads the checked-in bulletin catalogue. It cannot fetch new bulletins, calculate a frost watch, send mail or generate speech. A saved text card expires within 15 minutes, sooner if a refresh is due.

With the server running, use `node scripts/check-connected.cjs` in a second terminal with Chrome installed. This check needs a working forecast provider. It compares all three languages, hourly rows and advisory text against the API and reloads the saved Telugu text offline. Add `--all-fields` to check every combination in the catalogue through the local read-only handler. The handler reuses one forecast per district.

## Explore the demo

1. Play the alert. Switch languages to hear the same simulated night in Hindi or Telugu. Changing the selection stops the old recording.
2. Choose 12, 24 or 48 hours. Tap the temperature graph or use the arrow keys to inspect humidity, wind and cloud cover for each hour.
3. Try a warning upgrade, saved data or a weather outage in the simulation selector. Check the separate frost and late-blight notices. Follow the [IMD district bulletin link](https://mausam.imd.gov.in/responsive/agromet_adv_ser_district_current_lo.php) for official information.
4. Open the email preview. The simulation cannot subscribe or send. It illustrates the original Ludhiana potato case. Switch to Live weather for the full catalogue.

The example starts at 21:00 IST on 18 December 2026. All plotted data and warnings are synthetic. Use official, current sources for real decisions. A missing notice is no assurance of safety.

## Run the simulation locally

Use Node 22.22.3 or compatible and npm. No AWS credentials are required for the simulation.

```sh
cd frontend
npm ci
npm run dev
```

Open the local URL Vite prints. For a production build and browser tests, run these commands from frontend. The tests use installed Google Chrome and start two isolated Vite servers on ports 5182 and 5183.

```sh
npm run build
npm test
```

The default build is simulation-only. Keep the connected build settings below for the regional pilot. Serve the **contents** of frontend/dist from the site root, including the forecast, advisories and guide directories with their own index files. Never put a credential in a VITE variable or in public assets.

## Frontend credits

[Third-party notices](frontend/public/ui-credits.txt) ship with the [hosted demo](https://demo.d3bdd5zol5ixd0.amplifyapp.com/ui-credits.txt). After changing frontend dependencies, run `npm ci` and `npm run credits` in `frontend`. Review the changes and commit the updated notices. The production build checks for stale credits.

## Integration boundary

Amplify opens the regional pilot, defaulting to Ludhiana and potato. The weather service retrieves Open-Meteo forecasts on demand. An offline live copy stores expiring text in the selected language. Select **Explore simulation** to see example alerts, play sample audio and preview email separately. The video shows that earlier simulation release.

- Use `PublicAccess=on` for the public SAM stack with `WebOrigin` set to the exact Amplify origin. The default is off. Disabling the gateway alone does not stop the scheduled worker.
- For a connected build, set `VITE_MODE=live`, `VITE_API_BASE_URL` to the API origin and both `VITE_READ_ONLY` and `VITE_DEVICE_ONLY` to false. Only the server reads the encrypted parameter `/frostshield/live/sarvam`. Signed audio links expire within five minutes. Supported devices can use local speech if cloud generation is unavailable.
- The app requests audio on demand. Each day in India the service allows up to 60 synthesis attempts, with three per card. Cached playback does not consume this allowance. SNS confirmation requests are limited to 20 per day, three per source IP and one per address. Short-lived hashed counters use DynamoDB TTL. These limits do not cap AWS bills.
- A scheduled worker checks [reviewed bulletins](content/sources/README.md) every 15 minutes. Catalogue changes require a content layer deployment. Only valid alerts for confirmed subscribers can be delivered. SNS handles confirmation and unsubscribe. Existing Ludhiana potato topics remain intact. Other district, crop and language combinations use separate topics created on first opt-in. They persist outside CloudFormation. Review their subscriptions separately when retiring the stack. The pilot has no automatic bulletin ingestion or validated frost prediction model.
- For the [read-only server](backend/weather/README.md), set VITE_MODE=live, VITE_READ_ONLY=true and VITE_API_BASE_URL to the HTTPS API origin at build time. Allow the frontend origin in CORS. The local launcher supplies these settings automatically for loopback HTTP.
- The client checks [shared response schemas](contracts/schemas), mode, language, coverage and freshness. It does not send a simulation token or silently substitute fixtures after a live failure.
- The public API serves health, forecast, advisory, audio and subscription routes. There is no public simulation or send-mail route.
- [Weather branch](https://github.com/shinesh07/frostshield-kisan/tree/weather-api) · [Advisory and voice branch](https://github.com/shinesh07/frostshield-kisan/tree/voice-email) · [API agreement](contracts/README.md)

## Team review

Member 1 owns weather and AWS integration. Member 2 owns verified advisories, speech and delivery. Member 3 owns the interface, browser tests and presentation. [PR #10](https://github.com/shinesh07/frostshield-kisan/pull/10) merged the redesigned interface, saved cards and forecast checks. The live pilot and simulation share an Amplify site. See the [verification record](docs/verification.md) for the separate AWS tests.

See [sources and credits](docs/research/sources.md), [mobile screen](docs/screenshots/phone.png), [saved card](docs/screenshots/offline.png) and [English captions](docs/demo.srt).
