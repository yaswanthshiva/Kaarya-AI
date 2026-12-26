import asyncio
import httpx

from fastapi import APIRouter, HTTPException, UploadFile
from app import config


router = APIRouter(
    prefix="/api",
    tags=["Documents"]
)

BASE = "https://api.sarvam.ai/doc-ai/v1/job"


@router.post("/read-document")
async def read_document(file: UploadFile):

    # Retrieve API key

    key = config.api_key()

    if not key:
        raise HTTPException(
            503,
            "Missing SARVAM_API_KEY."
        )

    # Maximum upload size of 5 MB

    limit = 5 * 1024 * 1024

    raw = await file.read(limit + 1)

    if len(raw) > limit:
        raise HTTPException(
            413,
            "Use a file of 5 MB or less."
        )

    # Validate file format

    if raw.startswith(b"%PDF-"):

        name = "notice.pdf"
        mime = "application/pdf"

    elif raw.startswith(b"\x89PNG\r\n\x1a\n"):

        name = "notice.png"
        mime = "image/png"

    elif raw.startswith(b"\xff\xd8\xff"):

        name = "notice.jpg"
        mime = "image/jpeg"

    else:

        raise HTTPException(
            415,
            "Choose a PDF, PNG or JPEG."
        )

    try:

        async with asyncio.timeout(120), httpx.AsyncClient(
            headers={
                "api-subscription-key": key
            },
            timeout=30
        ) as client:

            # Create Document AI job

            response = await client.post(

                f"{BASE}/parse",

                files={
                    "file": (name, raw, mime)
                },

                data={
                    "language": "en-IN",
                    "output_format": "json"
                }
            )

            job = response.raise_for_status().json()["job_id"]

            url = f"{BASE}/{job}"

            # Wait for document processing

            while True:

                response = await client.get(
                    f"{url}/status"
                )

                state = response.raise_for_status().json()["status"]

                if state == "completed":
                    break

                if state in {
                    "failed",
                    "rejected",
                    "partially_completed"
                }:

                    raise HTTPException(
                        502,
                        f"Document AI job: {state}."
                    )

                await asyncio.sleep(3)

            # Retrieve extracted document

            response = await client.get(
                f"{url}/results"
            )

            doc = response.raise_for_status().json()["documents"][0]

            if doc.get("partial"):

                raise HTTPException(
                    502,
                    "Some pages were not read."
                )

            # Combine extracted text in reading order

            text = "\n".join(

                block["text"].strip()

                for page in sorted(
                    doc["pages"],
                    key=lambda p: p["page_num"]
                )

                for block in sorted(
                    page["blocks"],
                    key=lambda b: b["reading_order"]
                )

                if block.get("text")

            ).strip()

    except (TimeoutError, httpx.TimeoutException):

        raise HTTPException(
            504,
            "Document AI timed out."
        ) from None

    except httpx.HTTPStatusError as exc:

        status = exc.response.status_code

        raise HTTPException(
            429 if status == 429 else 502,
            f"Document AI returned HTTP {status}."
        ) from None

    except (
        httpx.RequestError,
        KeyError,
        TypeError,
        ValueError,
        IndexError,
        AttributeError
    ):

        raise HTTPException(
            502,
            "Could not read Document AI results."
        ) from None

    if not text:

        raise HTTPException(
            422,
            "No readable text found."
        )

    return {
        "text": text
    }