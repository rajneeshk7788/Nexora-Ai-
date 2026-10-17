from .health import router as health_router
from .models import router as models_router
from .chat import router as chat_router
from .openai import router as openai_router
from .ws import router as ws_router

__all__ = ["health_router", "models_router", "chat_router", "openai_router", "ws_router"]
