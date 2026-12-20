"""Open-Meteo adapter for one representative point, not a field measurement."""

import json
import math
from datetime import timedelta, timezone
from urllib.parse import urlencode
from urllib.request import urlopen

IST = timezone(timedelta(hours=5, minutes=30))
HOUR = timedelta(hours=1)
POINT = "Ludhiana, Punjab"
LATITUDE, LONGITUDE = 30.9010, 75.8573
# Open-Meteo returns the centre of a model grid cell. Allow a nearby cell,
# but never silently label a distant point as the pilot location.
MAX_GRID_OFFSET_KM = 15
SOURCE = "https://open-meteo.com/"
FIELDS = {
    "temperature_2m": ("temperatureC", "°C", -100, 70),
    "relative_humidity_2m": ("humidityPct", "%", 0, 100),
    "wind_speed_10m": ("windKmh", "km/h", 0, 500),
    "cloud_cover": ("cloudPct", "%", 0, 100),
}
URL = "https://api.open-meteo.com/v1/forecast?" + urlencode(
    {
        "latitude": f"{LATITUDE:.4f}",
        "longitude": f"{LONGITUDE:.4f}",
        "hourly": ",".join(FIELDS),
        "timezone": "Asia/Kolkata",
        "forecast_days": 4,
        "temperature_unit": "celsius",
        "wind_speed_unit": "kmh",
    },
    safe=",",
)


def fetch():
    with urlopen(URL, timeout=4) as response:
        return json.loads(response.read(256_000))


def next_hour(now):
    return now.astimezone(IST).replace(minute=0, second=0, microsecond=0) + HOUR


def validate_rows(rows, first):
    if not isinstance(rows, list) or len(rows) != 48:
        raise ValueError("Incomplete horizon")
    for i, row in enumerate(rows):
        if row["time"] != (first + i * HOUR).isoformat():
            raise ValueError("Nonconsecutive hours")
        for key, _, low, high in FIELDS.values():
            value = row[key]
            if (
                type(value) not in (int, float)
                or not math.isfinite(value)
                or not low <= value <= high
            ):
                raise ValueError("Invalid " + key)


def normalize(data, now):
    lat, lon = data["latitude"], data["longitude"]
    if any(type(v) not in (int, float) or not math.isfinite(v) for v in (lat, lon)):
        raise ValueError("Invalid forecast coordinates")
    # Local equirectangular distance for the pilot area.
    offset = 111.2 * math.hypot(
        lat - LATITUDE, (lon - LONGITUDE) * math.cos(math.radians(LATITUDE))
    )
    if offset > MAX_GRID_OFFSET_KM:
        raise ValueError("Forecast outside pilot area")
    if data["timezone"] != "Asia/Kolkata" or data["utc_offset_seconds"] != 19800:
        raise ValueError("Unexpected timezone")
    units, hourly = data["hourly_units"], data["hourly"]
    times = hourly["time"]
    if units["time"] != "iso8601" or not isinstance(times, list):
        raise ValueError("Invalid time axis")
    for field, (_, unit, _, _) in FIELDS.items():
        values = hourly[field]
        if (
            units[field] != unit
            or not isinstance(values, list)
            or len(values) != len(times)
        ):
            raise ValueError("Invalid units or length for " + field)

    first = next_hour(now)
    start = times.index(first.replace(tzinfo=None).isoformat(timespec="minutes"))
    rows = []
    for i in range(start, min(start + 48, len(times))):
        row = {"time": times[i] + ":00+05:30"}
        for field, (key, _, _, _) in FIELDS.items():
            row[key] = hourly[field][i]
        rows.append(row)
    validate_rows(rows, first)
    return {
        "status": "fresh",
        "point": POINT,
        "source": SOURCE,
        "fetchedAt": now.astimezone(IST).isoformat(),
        "hours": rows,
    }
