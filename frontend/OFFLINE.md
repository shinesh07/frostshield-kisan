# Taking an outlook to the field

Choose **Save for offline** on Overview or Advisories while connected. Once the app confirms the save, open the saved card or reopen any of the four pages in the same browser without a connection. Opening the simulation leaves a saved live card intact. The next explicit save replaces the single local copy. The refresh link restores the saved district, crop and language. Remove the card with **Remove copy**. Private browsing and device storage limits can prevent saving. A small illustration is embedded if available. Missing artwork never blocks access to the text.

The coldest hour is the first minimum among available future hours from 18:00 up to 06:00 IST. Before dawn, the window starts the preceding evening. The display uses the forecast point air temperature and never derives a frost warning from it.

- The public demo uses fixed fictional conditions. Its watch copy includes the three existing sample MP3s where available. The English and Hindi recordings have been trimmed to remove a spoken punctuation mark. All simulated cards retain the test notice.
- Live copies contain the selected language, readable text, issuer, validity, forecast source and time. They exclude signed audio, email addresses and API requests. The copy expires by the earliest card refresh deadline, within 15 minutes and sooner if a bulletin or weather hour expires. A new live version invalidates the previous copy on that device. The phone clock must be accurate.
- An offline copy cannot receive a warning upgrade until the user reconnects. For current information, reconnect and check the district bulletin.

## Reproduce the demo

Run `npm ci`, `npm run build` and `npm run preview` in the frontend directory. Use localhost or HTTPS, serve the app at the origin root and serve `/field-worker.js` as JavaScript. Service workers require a [secure context](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers). The worker handles navigations to the four page paths, their index files and the saved card. API, audio and subscription requests bypass the worker.

Record a phone-width view of the watch and its lowest forecast hour. Save the card, set Chrome's network to offline, reload and play the Hindi recording. Switch to Telugu and show the previous voice stops. Reconnect and choose the warning scenario to demonstrate an independent notice during an outage. Keep the simulation label visible. Include the team's real AWS evidence separately.

Run `npm test` for the browser checks. The suite uses simulated API responses and a real browser network disconnect. The test clock advances through expiry without contacting any recipient or speech provider.
