# FrostShield Kisan

**[Try the public simulation on AWS Amplify](https://demo.d3bdd5zol5ixd0.amplifyapp.com/)** · [Architecture](docs/architecture/pilot.svg) · [Verification](docs/verification.md) · [Submission writeup](docs/submission.md)

A potato grower in Ludhiana needs to know whether a cold night has prompted an official warning. This mobile pilot separates a possible frost watch from official guidance and reads a sample alert in English, Hindi and Telugu.

![Simulated Ludhiana frost watch and hourly forecast](docs/screenshots/home.png)

## Explore the demo

1. Play the alert. Switch languages to hear the same simulated night in Hindi or Telugu. Changing the selection stops the old recording.
2. Choose 12, 24 or 48 hours. Tap the temperature graph or use the arrow keys to inspect humidity, wind and cloud cover for each hour.
3. Try a warning upgrade, saved data or a weather outage in the simulation selector. Check the separate frost and late-blight notices. Follow the [IMD district bulletin link](https://mausam.imd.gov.in/responsive/agromet_adv_ser_district_current_lo.php) for official information.
4. Open the email preview. No email is collected or sent on the public site. Select Agra or wheat to see the coverage boundary.

The example starts at 21:00 IST on 18 December 2026. All plotted data and warnings are synthetic. Use official, current sources for real decisions. A missing notice is no assurance of safety.

## Run locally

Use Node 22.23 or compatible and npm. No AWS credentials are required for the simulation.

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

## Integration boundary

The AWS weather endpoint is disabled. The independent public simulation uses bundled data and recorded MP3s. Connected mode requires a separately integrated server and a permitted frontend origin. Its browser tests intercept the network with contract examples.

- With VITE_MODE=live and an HTTPS VITE_API_BASE_URL set at build time, the client reads /api/advisory, requests /api/audio for renewal and submits /api/subscribe only on explicit opt-in. The forecast is embedded in the card.
- The client checks [shared response schemas](contracts/schemas), mode, language, coverage and freshness. It does not send a simulation token or silently substitute fixtures after a live failure.
- The weather branch alone exposes only forecast and health. Do not point the connected client at it. The integration branch must connect the remaining routes, handle subscription confirmations, protect simulation controls and resolve versioned email links before real notifications can be enabled.
- [Weather branch](https://github.com/shinesh07/frostshield-kisan/tree/weather-api) · [Advisory and voice branch](https://github.com/shinesh07/frostshield-kisan/tree/voice-email) · [API agreement](contracts/README.md)

## Team review

Member 1 owns weather and AWS integration. Member 2 owns verified advisories, speech and delivery. Member 3 owns the interface, browser tests and presentation. Review farmer-ui, app-integration and demo-docs in that order. Keep test resources separate from live subscriptions. Retest the merged revision before submission.

See [sources and credits](docs/research/sources.md), [mobile screen](docs/screenshots/phone.png) and [English captions](docs/demo.srt).
