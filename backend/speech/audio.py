"""Render the evaluated text. Never synthesize a client-supplied string."""

import base64
import json
import logging
from contextlib import closing
from datetime import UTC, datetime, timedelta
from http.client import HTTPException, HTTPSConnection

from advisories.cards import NO_AUDIO
from advisories.validity import deadline
from botocore.exceptions import BotoCoreError, ClientError


def sarvam(text, key):
    if not key:
        raise ValueError("Missing server credential")
    body = json.dumps(
        {
            "text": text,
            "language_code": "te-IN",
            "model": "bulbul:v3",
            "speaker": "shubh",
            "output_audio_codec": "mp3",
        }
    ).encode()
    with closing(HTTPSConnection("api.sarvam.ai", timeout=8)) as conn:
        conn.request(
            "POST",
            "/text-to-speech",
            body,
            {"Content-Type": "application/json", "api-subscription-key": key},
        )
        response = conn.getresponse()
        if response.status != 200:
            raise OSError("Speech provider unavailable")
        encoded = json.loads(response.read(6000000))["audios"]
        if not isinstance(encoded, list) or len(encoded) != 1:
            raise ValueError("Invalid audio response")
        return base64.b64decode(encoded[0], validate=True)


def synthesize(card, polly, key):
    if card["language"] == "te-IN":
        return sarvam(card["displayText"], key)
    if polly is None:
        raise ValueError("Polly is not configured")
    result = polly.synthesize_speech(
        Engine="neural",
        VoiceId="Kajal",
        LanguageCode=card["language"],
        # Kajal reads the typographic separator aloud as "middle dot".
        Text=card["displayText"].replace(" · ", ", "),
        TextType="text",
        OutputFormat="mp3",
    )
    with closing(result["AudioStream"]) as stream:
        return stream.read()


def playback(
    card,
    *,
    language,
    s3,
    bucket,
    polly,
    sarvam_key=None,
    load_key=None,
    permit=None,
    clock=lambda: datetime.now(UTC),
):
    """Resolve a stored card, clip the signed link lifetime to its earliest expiry."""
    if not bucket or s3 is None or language != card.get("language"):
        return NO_AUDIO.copy()
    end = deadline(card, clock())
    if end is None:
        return NO_AUDIO.copy()
    key = f"speech/v2/{card['mode']}/{language}/{card['cardId']}.mp3"
    params = {"Bucket": bucket, "Key": key}
    try:
        try:
            metadata = s3.head_object(**params)
            if metadata.get("ContentType") != "audio/mpeg" or not metadata.get(
                "ContentLength"
            ):
                raise ValueError("Invalid cached audio")
        except ClientError as exc:
            if exc.response["Error"]["Code"] not in ("404", "NotFound", "NoSuchKey"):
                raise
            if permit is not None and not permit():
                return NO_AUDIO.copy()
            if language == "te-IN" and load_key is not None:
                sarvam_key = load_key()
            data = synthesize(card, polly, sarvam_key)
            if not isinstance(data, bytes) or not (
                data.startswith(b"ID3")
                or (len(data) > 1 and data[0] == 255 and data[1] & 224 == 224)
            ):
                raise ValueError("Expected MP3")
            s3.put_object(
                **params,
                Body=data,
                ContentType="audio/mpeg",
                ServerSideEncryption="AES256",
                CacheControl="private, no-store",
            )
        now = clock()
        seconds = min(300, int((end - now).total_seconds()))
        if seconds < 1:
            return NO_AUDIO.copy()
        url = s3.generate_presigned_url("get_object", Params=params, ExpiresIn=seconds)
        if not url.startswith("https://"):
            raise ValueError("Insecure playback link")
        return {
            "status": "ready",
            "url": url,
            "expiresAt": (now + timedelta(seconds=seconds)).isoformat(),
        }
    except (
        BotoCoreError,
        ClientError,
        OSError,
        HTTPException,
        ValueError,
        AttributeError,
        KeyError,
        TypeError,
    ) as exc:
        logging.getLogger(__name__).warning(
            "Audio unavailable (%s)", type(exc).__name__
        )
        return NO_AUDIO.copy()
