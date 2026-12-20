"""Shared with the client. Names use the same language order as LANGUAGES."""

import json
import os
from pathlib import Path

base = Path(__file__).resolve().parents[1]
root = Path(
    os.getenv(
        "FROST_CONTENT_ROOT",
        base / "content" if (base / "content").is_dir() else base.parent / "content",
    )
)
catalogue = json.loads((root / "coverage.json").read_text(encoding="utf-8"))
DISTRICTS = catalogue["districts"]
CROPS = catalogue["crops"]


def supported(district, crop):
    return (
        isinstance(district, str)
        and isinstance(crop, str)
        and district in DISTRICTS
        and crop in CROPS
    )


def point(district):
    row = DISTRICTS[district]
    return row["name"][0] + ", " + catalogue["states"][row["state"]][0]
