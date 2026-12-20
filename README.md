# FrostShield Kisan

**[Try the public simulation on AWS Amplify](https://demo.d3bdd5zol5ixd0.amplifyapp.com/)** · [Architecture](docs/architecture/pilot.svg) · [Verification](docs/verification.md) · [Submission writeup](docs/submission.md)

A potato grower in Ludhiana needs to know whether a cold night has prompted an official warning. This mobile pilot separates a possible frost watch from official guidance and reads a sample alert in English, Hindi and Telugu.

![Simulated Ludhiana frost watch and hourly forecast](docs/screenshots/home.png)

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

With the server running, use `node scripts/check-connected.cjs` in a second terminal with Chrome installed. This check needs a working forecast provider. It compares all three languages against the API and reloads the saved Telugu text offline.

## Explore the demo

1. Play the alert. Switch languages to hear the same simulated night in Hindi or Telugu. Changing the selection stops the old recording.
2. Choose 12, 24 or 48 hours. Tap the temperature graph or use the arrow keys to inspect humidity, wind and cloud cover for each hour.
3. Try a warning upgrade, saved data or a weather outage in the simulation selector. Check the separate frost and late-blight notices. Follow the [IMD district bulletin link](https://mausam.imd.gov.in/responsive/agromet_adv_ser_district_current_lo.php) for official information.
4. Open the email preview. No email is collected or sent on the public site. Select Agra or wheat to see the coverage boundary.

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

Deploy only the **contents** of frontend/dist to a manual Amplify hosting branch. The public demo uses VITE_MODE=demo, which is also the default. Never put a credential in a VITE variable or in public assets.

## Frontend credits

[Third-party notices](frontend/public/ui-credits.txt) ship with the [hosted demo](https://demo.d3bdd5zol5ixd0.amplifyapp.com/ui-credits.txt). After changing frontend dependencies, run `npm ci` and `npm run credits` in `frontend`. Review the changes and commit the updated notices. The production build checks for stale credits.

## Integration boundary

The public simulation uses bundled data and recorded MP3s. The AWS weather endpoint is disabled. The combined server changes have only been tested locally. The regular browser test suite uses contract examples.

- For the [read-only server](backend/weather/README.md), set VITE_MODE=live, VITE_READ_ONLY=true and VITE_API_BASE_URL to the HTTPS API origin at build time. Allow the frontend origin in CORS. The local launcher supplies these settings automatically for loopback HTTP.
- The client checks [shared response schemas](contracts/schemas), mode, language, coverage and freshness. It does not send a simulation token or silently substitute fixtures after a live failure.
- The local server adds GET /api/advisory to the forecast and health routes. Enabling interactive delivery still requires private audio renewal, subscription confirmation, protected simulation controls and versioned email links.
- [Weather branch](https://github.com/shinesh07/frostshield-kisan/tree/weather-api) · [Advisory and voice branch](https://github.com/shinesh07/frostshield-kisan/tree/voice-email) · [API agreement](contracts/README.md)

## Team review

Member 1 owns weather and AWS integration. Member 2 owns verified advisories, speech and delivery. Member 3 owns the interface, browser tests and presentation. [PR #10](https://github.com/shinesh07/frostshield-kisan/pull/10) merged the redesigned interface, saved cards and forecast checks. Amplify hosts the simulation only. See the [verification record](docs/verification.md) for the separate AWS tests.

See [sources and credits](docs/research/sources.md), [mobile screen](docs/screenshots/phone.png), [saved card](docs/screenshots/offline.png) and [English captions](docs/demo.srt).
