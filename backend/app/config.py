"""Local configuration. Never send the subscription key to the client."""
import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")
SARVAM_URL = "https://api.sarvam.ai/v2/chat/completions"
SARVAM_MODEL = "sarvam-105b"


def api_key() -> str:
    return os.getenv("SARVAM_API_KEY", "").strip()
