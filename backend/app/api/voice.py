"""Kaarya AI voice transcription using Saaras."""

import httpx

from fastapi import (
    APIRouter,
    HTTPException,
    UploadFile
)

from app import config


router = APIRouter(
    prefix="/api/voice",
    tags=["Voice"]
)


# Maximum recording size - 2 MB

LIMIT = 2 * 1024 * 1024


@router.post("/transcribe")
async def transcribe(file: UploadFile):

    key = config.api_key()


    if not key:

        raise HTTPException(
            503,
            "Missing Sarvam API key."
        )


    # Validate recording format

    if (
        file.content_type or ""
    ).split(";")[0] not in {

        "audio/webm",
        "video/webm"

    }:

        raise HTTPException(
            415,
            "Please record WebM audio in Chrome."
        )


    # Read recording

    audio = await file.read(LIMIT + 1)


    if len(audio) > LIMIT:

        raise HTTPException(
            413,
            "Recording exceeds 2 MB."
        )


    # Verify WebM container signature

    if not audio.startswith(
        b"\x1a\x45\xdf\xa3"
    ):

        raise HTTPException(
            422,
            "Empty or invalid recording. Record again."
        )


    # Send recording to Sarvam Saaras

    try:

        async with httpx.AsyncClient(
            timeout=45
        ) as client:

            response = await client.post(

                "https://api.sarvam.ai/speech-to-text",

                headers={

                    "api-subscription-key": key

                },

                data={

                    "model": "saaras:v4",

                    "mode": "transcribe"

                },

                files={

                    "file": (

                        "notice.webm",

                        audio,

                        "audio/webm"

                    )

                }

            )


        if response.status_code == 429:

            raise HTTPException(

                429,

                "Speech limit reached. Try again later."

            )


        response.raise_for_status()

        data = response.json()


    except httpx.TimeoutException:

        raise HTTPException(

            504,

            "Speech transcription timed out."

        ) from None


    except httpx.HTTPStatusError as exc:

        status = exc.response.status_code

        raise HTTPException(

            502,

            f"Saaras returned HTTP {status}."

        ) from None


    except (
        httpx.RequestError,
        ValueError
    ):

        raise HTTPException(

            502,

            "Could not read the Saaras response."

        ) from None


    # Validate transcript

    if (
        not isinstance(data, dict)
        or not isinstance(
            data.get("transcript"),
            str
        )
    ):

        raise HTTPException(

            502,

            "Unexpected Saaras response."

        )


    text = data["transcript"].strip()


    if not text:

        raise HTTPException(

            422,

            "No speech detected. Please try again."

        )


    return {

        "text": text,

        "language": data.get("language_code")

    }