"""Run from backend with uv run python -m uvicorn app.main:app --reload."""
from pathlib import Path
from app.api.voice import router as voice_router

from fastapi import FastAPI
from fastapi.responses import FileResponse

from app import config
from app.api.tasks import router as tasks_router
from app.api.documents import router as documents_router

from app.api.unblock import router as unblock_router
from app.api.action_voice import router as action_voice_router
from app.api.ask import router as ask_router
from app.api.duplicate import router as duplicate_router

app = FastAPI(
    title="Kaarya AI",
    version="0.1.0",
    description="Turn a short notice into draft tasks for review.",
)
app.include_router(tasks_router)
app.include_router(documents_router)
app.include_router(unblock_router)
app.include_router(voice_router)
app.include_router(action_voice_router)
app.include_router(ask_router)
app.include_router(duplicate_router)

@app.get("/", include_in_schema=False)
def home():
    return FileResponse(Path(__file__).parent / "static" / "index.html")


@app.get("/health")
def health():
    """Check whether the key is present locally without calling Sarvam."""
    return {"status": "ok", "key_loaded": bool(config.api_key())}
