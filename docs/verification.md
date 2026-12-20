# Verification record

## Four-page review after PR 14 · 20 December 2026

The review branch starts at `f722ea2`. The default simulation build and read-only connected build passed the dependency notice check and production build. All 126 Python tests, 24 Chrome tests and CloudFormation lint passed. Regression checks cover regional test email labels in all three languages, switching between live and demo without losing a saved live card, district and crop routing, the night filter, temperature shortcuts, CSV contents and offline navigation.

With the [connected preview](../README.md#local-connected-preview) running, `node scripts/check-connected.cjs --all-fields` verified 48 fresh hours for each of 240 district, crop and language combinations. Ten district forecasts were shared across crops and languages. The check compared the displayed timestamps, temperatures and advisory text to API responses, saved the Telugu card and reopened it offline from the guide. This used the local handler, Open-Meteo and Moto storage.

Automated Chrome checks found no page errors, horizontal overflow or axe accessibility violations in 56 page and viewport combinations across both builds, from 320 to 1440 pixels wide. These checks cover the initial views. Native-device and fluent-speaker reviews remain useful.

The previously published Amplify site returned 48 fresh Ludhiana hours. The warning simulation made no additional advisory requests. The four-page changes remain pending review. No deployment, live subscription, farmer email or cloud speech request was made during these checks.

[Screens and local walkthrough](../README.md#four-page-review)

## Regional rollout · 20 December 2026

Each district returned 48 fresh hours through the public API. Automated checks covered all 240 district, crop and language combinations, separate cache keys and distinct SNS audiences. The regional opt-in test used an emulated topic. On Amplify, Chrome switched from Ludhiana to Guntur to Kurnool, remembered groundnut after a reload, played all three cloud recordings and restored the saved Telugu text offline. No live email was sent. The earlier video demonstrates the Ludhiana potato simulation.

## Live pilot · 20 December 2026

Amplify deployment 4 opens the live pilot. The recording below predates activation. In mobile Chrome, English, Hindi and Telugu each displayed 48 forecast hours and played private MP3 audio. Telugu text reloaded offline. The sample warning at `/?mode=demo` made no API calls. The API accepted the Amplify preflight and rejected an invalid subscription. A worker check suppressed all three languages without current verified notices. No new email receipt was tested. Local checks passed 119 Python and 16 Chrome tests.

## Amplify release · 20 December 2026

Deployment 2 published the simulation from ca3d196 after PR #10 merged. Chrome exercised time-lapse, saved a card, disconnected, reloaded and played all three recordings offline. After reconnecting, the browser displayed the simulated warning and email preview. No API requests or form submissions were observed. API Gateway reported the default endpoint disabled before and after deployment.

## Pilot integration · 20 December 2026

The combined revision passed 117 Python tests and 16 Chrome tests, both frontend builds, CloudFormation lint and a local SAM build. The translated template contained all three GET routes and disabled the default execute-api endpoint. No stack update was performed.

- **Location** · The 15 km guard accepts a synthetic point at 14.99 km and rejects one at 15.01 km. It catches gross routing errors such as Agra. It cannot verify field-level conditions. The new cache key prevents unverified v1 data from being reused during an outage.
- **Connected preview** · Open-Meteo supplied 48 hours with a shared fetch time of 09:00:25 IST across English, Hindi and Telugu. The saved Telugu text matched after an offline reload. The local handler used an emulated DynamoDB table.
- **Recording** · The [English captions](demo.srt) accompany the updated walkthrough with captures from the hosted simulation, time-lapse and offline playback. CloudWatch and DynamoDB measurements below came from the earlier AWS test.


## Field interface · 19 December 2026

The production build and 16 Chrome tests passed. The four additional checks exercise the time-lapse controls, the relationship between the selected hour and the illustration, 320-pixel reduced-motion layouts in all three languages and offline voice playback when artwork fails. On a phone-width viewport the read-only local server returned the same 48-hour forecast timestamp in each language. The saved Telugu text matched the connected response after disabling browser network access. No deployment or notification was triggered.

The local server now handles idle browser connections independently. The previous single-connection server timed out during testing. With the change, six simultaneous requests for the page, assets and API returned HTTP 200 while three other connections stayed idle. The connected browser check also tries both localhost and 127.0.0.1. The light theme passed the 16 Chrome checks and automated accessibility scans on desktop, phone, the email dialog and the saved card.

[Desktop](screenshots/home.png) · [Phone](screenshots/phone.png) · [Telugu](screenshots/telugu.png) · [Offline](screenshots/offline.png)

## Combined review · 19 December 2026

The combined checkout passed 114 Python tests, 12 Chrome tests, the frontend production build and CloudFormation lint. The Lambda Makefile package was checked with an isolated content root. The connected local preview returned a fresh 48-hour Open-Meteo forecast with the same retrieval timestamp in English, Hindi and Telugu. With network access disabled, the saved Telugu text matched the last response. [Reproduce the connected check](../README.md#local-connected-preview).

This run used local DynamoDB emulation. It did not deploy infrastructure or test live speech or email delivery. The offline audio demonstration uses prerecorded simulation clips. For the final recording, show actual AWS usage separately as required by the [Winter Hacks rules](https://www.wemakedevs.org/aws/winter/rules).

## Earlier team checks · 18 December 2026

| Check | Evidence | Boundary |
| --- | --- | --- |
| AWS Amplify | The demo deployment succeeded. A separate Chrome run loaded the hosted page, played all three MP3s, switched scenarios and opened the email preview. No /api/ requests occurred. | Static demo only |
| Browser tests | Five Playwright tests passed in Chrome. They cover phone layouts, hour selection, unsupported locations and crops, all three recordings, cancellation, audio failure, email preview, opt-in, malformed or stale live data and recovery. | Live client requests were intercepted with fixtures |
| Weather backend | At 20:38 IST the deployed API returned 48 hours. A repeat response matched the DynamoDB snapshot. | API Gateway disabled after testing |
| Delivery | One private simulated SNS alert reached a confirmed inbox. Polly playback used private S3. The Sarvam recording passed local MP3 and emulated cache checks. | Temporary test resources removed. Public email is a preview |
| Backend tests | 26 weather and 40 advisory, audio and delivery tests passed together in a temporary combined checkout. | Branches still await review and integration |

![CloudWatch duration and DynamoDB values reformatted from the AWS CLI with identifiers removed](screenshots/aws-check.png)

The two forecast calls took 718.60 ms and 13.73 ms in Lambda. These are individual observations. They do not establish typical latency or guaranteed speedup.

## Before enabling connected mode

- Test on real devices with fluent speakers. Check whether a grower can identify the warning source, validity and next step without help.
- Confirm local sources, review translations and obtain validation for regional rules. Do not send unvalidated watches.
- Resolve the current card from an authorised server, verify audio expiry and ensure opt-out works. Check the deployed CORS origin.
- Run the browser suite and a private integration test on the final revision. Verify saved weather during a forced provider rate limit, then expiry, without sending a new calculated alert.
- Check the [rules](https://www.wemakedevs.org/aws/winter/rules), signed-out repository link, public or unlisted YouTube link and team verification before a single team submission. The video file is local pending publication.
