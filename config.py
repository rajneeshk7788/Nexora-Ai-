import os
from typing import List
from dotenv import load_dotenv

load_dotenv()

class Settings:
    OLLAMA_BASE_URL: str = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
    SERVER_HOST: str = os.getenv("SERVER_HOST", "0.0.0.0")
    SERVER_PORT: int = int(os.getenv("SERVER_PORT", "8000"))
    SERVER_RELOAD: bool = os.getenv("SERVER_RELOAD", "true").lower() in ("true", "1", "yes")
    DEFAULT_MODEL: str = os.getenv("DEFAULT_MODEL", "interview-copilot:qwen7b")
    # How long Ollama keeps a model in memory after a request (avoids slow reloads)
    MODEL_KEEP_ALIVE: str = os.getenv("MODEL_KEEP_ALIVE", "30m")
    REQUEST_TIMEOUT: float = float(os.getenv("REQUEST_TIMEOUT", "180.0"))
    
    _cors_raw: str = os.getenv("CORS_ORIGINS", "*")
    @property
    def cors_origins(self) -> List[str]:
        if self._cors_raw.strip() == "*":
            return ["*"]
        return [origin.strip() for origin in self._cors_raw.split(",") if origin.strip()]

settings = Settings()
