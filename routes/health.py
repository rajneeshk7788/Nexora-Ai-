import os
import time
from fastapi import APIRouter
try:
    from ..client import ollama_client
    from ..config import settings
except (ImportError, ValueError):
    from client import ollama_client
    from config import settings

router = APIRouter(tags=["Health"])

START_TIME = time.time()

@router.get("/health")
async def health_check():
    """Health check endpoint checking both LLM Server and upstream Ollama status."""
    ollama_status = await ollama_client.check_health()
    uptime_seconds = round(time.time() - START_TIME, 2)
    
    models = []
    if ollama_status["status"] == "connected":
        try:
            raw_models = await ollama_client.list_models()
            models = [m.get("name") for m in raw_models]
        except Exception:
            pass

    return {
        "status": "healthy" if ollama_status["status"] == "connected" else "degraded",
        "service": "llm-server",
        "uptime_seconds": uptime_seconds,
        "ollama": ollama_status,
        "default_model": settings.DEFAULT_MODEL,
        "available_models_count": len(models),
        "available_models": models
    }

@router.get("/api/ping")
async def ping():
    return {"ping": "pong", "time": time.time()}
