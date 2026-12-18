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
    result = polly.synthesize_speech(
        Engine="neural",
        VoiceId="Kajal",
        LanguageCode=card["language"],
        Text=card["displayText"],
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
    clock=lambda: datetime.now(UTC),
):
    """Resolve a stored card, clip the signed link lifetime to its earliest expiry."""
    if language != card["language"] or not bucket:
        return NO_AUDIO.copy()
    end = deadline(card, clock())
    if end is None:
        return NO_AUDIO.copy()
    key = f"speech/v1/{card['mode']}/{language}/{card['cardId']}.mp3"
    params = {"Bucket": bucket, "Key": key}
    try:
        try:
            s3.head_object(**params)
        except ClientError as exc:
            if exc.response["Error"]["Code"] not in ("404", "NotFound", "NoSuchKey"):
                raise
            data = synthesize(card, polly, sarvam_key)
            if not data or not (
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
        KeyError,
        TypeError,
    ) as exc:
        logging.getLogger(__name__).warning(
            "Audio unavailable (%s)", type(exc).__name__
        )
        return NO_AUDIO.copy()
