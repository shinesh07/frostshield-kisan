# Regional forecast service

This branch implements the forecast, health and advisory reads in the [shared contract](../../contracts/README.md). The SAM template also includes separate delivery and scheduled alert functions. See the [deployment notes](../../README.md#integration-boundary).

## Local verification

From the repository root, use Python 3.13 and a virtual environment. Tests use mocked AWS and weather responses. They need no credentials or network once dependencies are installed.

```sh
python3.13 -m venv .venv
. .venv/bin/activate
python -m pip install -r tests/backend/requirements.txt
PYTHONPATH=backend python -m pytest tests/backend -q
cfn-lint -t infra/weather.yaml
```

With the AWS SAM CLI and Make installed, build with `sam build --template-file infra/weather.yaml`. The Makefile packages api, weather and advisories. Lambda supplies boto3 and mounts the content layer at /opt, configured via FROST_CONTENT_ROOT. The template requires a WebOrigin parameter for CORS and supplies WEATHER_TABLE_NAME from the provisioned table. The [SAM HTTP API](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-resource-httpapi.html) defaults to private access. PublicAccess=on enables the default endpoint at BaseUrl. Use the local preview for connected tests.

## API behaviour

- GET /api/advisory?district=ludhiana&crop=potato&language=en-IN returns a text card with the forecast and separately reviewed notices. Hindi and Telugu use hi-IN and te-IN. Unsupported district and crop combinations skip weather lookup. Storage outages leave any valid official notice visible. Catalogue changes require an updated content layer.
- GET /api/forecast?district=ludhiana returns the next 48 whole hours in IST on a successful refresh. Each row has temperature in Celsius, wind in km/h, humidity and cloud cover in percent. Missing or malformed district slugs return 400. Unsupported points return 404.
- GET /api/health checks DynamoDB read access without calling the provider or exposing table names. It reports ok or degraded. It does not assert forecast freshness.
- A storage failure returns 503 for forecast reads. A provider outage returns 200 with saved or unavailable weather. Handle these separately.

## Cache and handoff

[Open-Meteo](https://open-meteo.com/en/docs) reports the model grid centre, which can differ from the requested coordinates. The pilot rejects missing or nonnumeric coordinates and cells more than 15 km from the configured point. This is a routing sanity check, not a measure of forecast accuracy or farm coverage. A failed check preserves the previous snapshot. A cache with the wrong point or provider is discarded.

Each district uses its own string partition key, for example `live#ludhiana#forecast-v2`. All crops in that district reuse the same weather snapshot. The first refresh starts cold because v1 snapshots lack grid validation. If the provider is down, the app reports unavailable weather until the first validated response arrives. Never point a simulation at this table. A conditional update gives one caller a 60-second refresh lease and limits retries after errors. Simultaneous requests may see the previous snapshot or unavailable during a cold refresh. A late writer cannot displace a newer lease holder.

The service validates hourly arrays, units, timestamps and values before replacing the snapshot. It reuses a successful response for up to 15 minutes, refreshing sooner if the next hour changes. Saved responses keep fetchedAt and drop elapsed hours. The last hour marks the end of usable coverage. During integration, only fresh results with a complete horizon may feed an independent watch. An official warning has its own validity.

Weather data by [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The service selects hourly data for one representative point per district from the [catalogue](../../content/coverage.json), normalises fields and adds IST offsets. Keep attribution visible in downstream displays. See [forecast API](https://open-meteo.com/en/docs) and [usage terms](https://open-meteo.com/en/terms).
