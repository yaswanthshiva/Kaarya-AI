"""Kaarya AI multilingual translation and speech output."""

from typing import Literal

import httpx

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app import config


router = APIRouter(
    prefix="/api/voice",
    tags=["Voice"]
)


# ============================================================
# REQUEST SCHEMA
# ============================================================

class ActionText(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    text: str = Field(
        min_length=1,
        max_length=1000
    )

    language: Literal[
        "en-IN",
        "te-IN",
        "hi-IN"
    ]


# ============================================================
# COMMON SARVAM API REQUEST
# ============================================================

async def sarvam(
    path: str,
    payload: dict
) -> dict:

    key = config.api_key()

    if not key:
        raise HTTPException(
            status_code=503,
            detail="Sarvam API key is missing."
        )

    try:

        async with httpx.AsyncClient(
            timeout=30
        ) as client:

            response = await client.post(
                f"https://api.sarvam.ai/{path}",
                headers={
                    "api-subscription-key": key
                },
                json=payload
            )

    except httpx.TimeoutException:

        raise HTTPException(
            status_code=504,
            detail="Sarvam timed out. Try again."
        ) from None

    except httpx.RequestError:

        raise HTTPException(
            status_code=502,
            detail="Could not connect to Sarvam."
        ) from None

    if response.status_code == 429:

        raise HTTPException(
            status_code=429,
            detail="Too many requests. Try again shortly."
        )

    if not response.is_success:

        raise HTTPException(
            status_code=502,
            detail=(
                f"Sarvam {path} returned "
                f"HTTP {response.status_code}."
            )
        )

    try:

        data = response.json()

    except ValueError:

        raise HTTPException(
            status_code=502,
            detail="Invalid Sarvam response."
        ) from None

    if not isinstance(data, dict):

        raise HTTPException(
            status_code=502,
            detail="Unexpected Sarvam response."
        )

    return data


# ============================================================
# PHASE 3 — TRANSLATION
# ============================================================

@router.post("/translate")
async def translate(body: ActionText):

    payload = {
        "model": "mayura:v1",
        "input": body.text,
        "source_language_code": "auto",
        "target_language_code": body.language
    }

    data = await sarvam(
        "translate",
        payload
    )

    text = data.get("translated_text")

    if (
        not isinstance(text, str)
        or not 1 <= len(text.strip()) <= 1000
    ):

        raise HTTPException(
            status_code=502,
            detail="No usable translation returned."
        )

    return {
        "text": text.strip()
    }


# ============================================================
# PHASE 4 — TEXT TO SPEECH
# ============================================================

@router.post("/speak")
async def speak(body: ActionText):

    speakers = {
        "en-IN": "ishita",
        "te-IN": "neha",
        "hi-IN": "priya"
    }

    payload = {
        "model": "bulbul:v3",
        "text": body.text,
        "language_code": body.language,
        "speaker": speakers[body.language],
        "output_audio_codec": "mp3"
    }

    data = await sarvam(
        "text-to-speech",
        payload
    )

    clips = data.get("audios")

    if not isinstance(clips, list) or not clips:

        raise HTTPException(
            status_code=502,
            detail="No audio returned."
        )

    if (
        not isinstance(clips[0], str)
        or not clips[0].strip()
    ):

        raise HTTPException(
            status_code=502,
            detail="Invalid audio returned."
        )

    return {
        "audio": clips[0]
    }