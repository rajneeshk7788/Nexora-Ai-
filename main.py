import os
import asyncio
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

import sys

# Ensure current directory is in sys.path
_current_dir = os.path.dirname(os.path.abspath(__file__))
if _current_dir not in sys.path:
    sys.path.insert(0, _current_dir)

try:
    from .config import settings
    from .client import ollama_client
    from .routes import (
        health_router,
        models_router,
        chat_router,
        openai_router,
        ws_router
    )
except (ImportError, ValueError):
    from config import settings
    from client import ollama_client
    from routes import (
        health_router,
        models_router,
        chat_router,
        openai_router,
        ws_router
    )

# Logging configuration
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("llm-server")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Check Ollama connection
    logger.info("Initializing LLM Server...")
    preload_task = None
    status = await ollama_client.check_health()
    if status["status"] == "connected":
        logger.info(f"Connected to Ollama at {settings.OLLAMA_BASE_URL}")
        try:
            models = await ollama_client.list_models()
            model_names = [m.get("name") for m in models]
            logger.info(f"Available Ollama models ({len(model_names)}): {', '.join(model_names)}")
        except Exception as e:
            logger.warning(f"Could not list models: {e}")
        # Load the default model in the background; the server starts right away
        preload_task = asyncio.create_task(ollama_client.preload(settings.DEFAULT_MODEL))
    else:
        logger.warning(
            f"Ollama is not reachable at {settings.OLLAMA_BASE_URL}. "
            "Please ensure Ollama is installed and running (`ollama serve`)."
        )
    
    yield

    # Shutdown
    logger.info("Shutting down LLM Server...")
    if preload_task:
        preload_task.cancel()
    await ollama_client.close()

app = FastAPI(
    title="Nexora AI - LLM Server Gateway",
    description="High-performance, async LLM gateway for Ollama with OpenAI API compatibility, SSE streaming, WebSockets, and built-in Studio UI.",
    version="1.0.0",
    lifespan=lifespan
)

# Enable CORS for Next.js, React, and browser clients
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    # Never send credentials to arbitrary origins: only allow them with an explicit allow-list
    allow_credentials=settings.cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Routers
app.include_router(health_router)
app.include_router(models_router)
app.include_router(chat_router)
app.include_router(openai_router)
app.include_router(ws_router)

# Mount Static Files & Studio UI
static_dir = os.path.join(os.path.dirname(__file__), "static")
if os.path.exists(static_dir):
    app.mount("/static", StaticFiles(directory=static_dir), name="static")

    @app.get("/", include_in_schema=False)
    async def serve_index():
        return FileResponse(os.path.join(static_dir, "index.html"))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host=settings.SERVER_HOST, port=settings.SERVER_PORT, reload=settings.SERVER_RELOAD)
