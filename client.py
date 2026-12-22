import json
import logging
from typing import AsyncGenerator, Dict, Any, List, Optional
import httpx
try:
    from .config import settings
except (ImportError, ValueError):
    from config import settings

logger = logging.getLogger("llm-server.client")

class OllamaClientError(Exception):
    def __init__(self, message: str, status_code: int = 500):
        super().__init__(message)
        self.status_code = status_code

class OllamaAsyncClient:
    def __init__(self, base_url: Optional[str] = None, timeout: Optional[float] = None):
        self.base_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
        self.timeout = timeout or settings.REQUEST_TIMEOUT
        self._client: Optional[httpx.AsyncClient] = None

    async def get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                base_url=self.base_url,
                timeout=httpx.Timeout(self.timeout, connect=5.0)
            )
        return self._client

    async def close(self):
        if self._client and not self._client.is_closed:
            await self._client.aclose()

    async def check_health(self) -> Dict[str, Any]:
        """Verify Ollama daemon is running and reachable."""
        try:
            client = await self.get_client()
            resp = await client.get("/")
            if resp.status_code == 200 and "Ollama is running" in resp.text:
                return {"status": "connected", "message": resp.text.strip(), "base_url": self.base_url}
            return {"status": "degraded", "message": f"Unexpected response: {resp.status_code}", "base_url": self.base_url}
        except httpx.ConnectError:
            return {
                "status": "disconnected",
                "message": f"Could not connect to Ollama at {self.base_url}. Make sure Ollama is installed and running (`ollama serve`).",
                "base_url": self.base_url
            }
        except Exception as e:
            return {"status": "error", "message": str(e), "base_url": self.base_url}

    async def list_models(self) -> List[Dict[str, Any]]:
        """List locally available models."""
        client = await self.get_client()
        try:
            resp = await client.get("/api/tags")
            resp.raise_for_status()
            data = resp.json()
            return data.get("models", [])
        except httpx.ConnectError:
            raise OllamaClientError(f"Cannot reach Ollama at {self.base_url}. Is Ollama running?", status_code=503)
        except httpx.HTTPStatusError as e:
            raise OllamaClientError(f"Ollama API error: {e.response.text}", status_code=e.response.status_code)

    async def show_model(self, name: str) -> Dict[str, Any]:
        """Show details about a specific model."""
        client = await self.get_client()
        try:
            resp = await client.post("/api/show", json={"name": name})
            resp.raise_for_status()
            return resp.json()
        except httpx.ConnectError:
            raise OllamaClientError("Cannot reach Ollama.", status_code=503)
        except httpx.HTTPStatusError as e:
            raise OllamaClientError(f"Model '{name}' lookup failed: {e.response.text}", status_code=e.response.status_code)

    async def pull_model(self, name: str, insecure: bool = False) -> AsyncGenerator[Dict[str, Any], None]:
        """Pull a model with streaming progress."""
        client = await self.get_client()
        try:
            async with client.stream(
                "POST",
                "/api/pull",
                json={"name": name, "insecure": insecure, "stream": True},
                timeout=httpx.Timeout(1800.0, connect=10.0) # Long timeout for download
            ) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if line.strip():
                        yield json.loads(line)
        except httpx.ConnectError:
            raise OllamaClientError("Cannot reach Ollama.", status_code=503)
        except httpx.HTTPStatusError as e:
            raise OllamaClientError(f"Pull failed: {e.response.text}", status_code=e.response.status_code)

    async def delete_model(self, name: str) -> bool:
        """Delete a local model."""
        client = await self.get_client()
        try:
            resp = await client.request("DELETE", "/api/delete", json={"name": name})
            resp.raise_for_status()
            return True
        except httpx.ConnectError:
            raise OllamaClientError("Cannot reach Ollama.", status_code=503)
        except httpx.HTTPStatusError as e:
            raise OllamaClientError(f"Delete failed: {e.response.text}", status_code=e.response.status_code)

    async def preload(self, model: str) -> None:
        """Load a model into memory so the first question is answered quickly."""
        try:
            await self.generate({"model": model})
            logger.info(f"Model ready: {model}")
        except Exception as e:
            logger.warning(f"Could not preload {model}: {e}")

    async def chat(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Non-streaming chat."""
        payload["stream"] = False
        payload.setdefault("keep_alive", settings.MODEL_KEEP_ALIVE)
        client = await self.get_client()
        try:
            resp = await client.post("/api/chat", json=payload)
            resp.raise_for_status()
            return resp.json()
        except httpx.ConnectError:
            raise OllamaClientError("Cannot reach Ollama.", status_code=503)
        except httpx.HTTPStatusError as e:
            raise OllamaClientError(f"Chat error: {e.response.text}", status_code=e.response.status_code)

    async def chat_stream(self, payload: Dict[str, Any]) -> AsyncGenerator[Dict[str, Any], None]:
        """Streaming chat yielding NDJSON chunks."""
        payload["stream"] = True
        payload.setdefault("keep_alive", settings.MODEL_KEEP_ALIVE)
        client = await self.get_client()
        try:
            async with client.stream("POST", "/api/chat", json=payload) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if line.strip():
                        try:
                            yield json.loads(line)
                        except json.JSONDecodeError:
                            continue
        except httpx.ConnectError:
            raise OllamaClientError("Cannot reach Ollama.", status_code=503)
        except httpx.HTTPStatusError as e:
            raise OllamaClientError(f"Chat stream error: {e.response.text}", status_code=e.response.status_code)

    async def generate(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Non-streaming text generation."""
        payload["stream"] = False
        payload.setdefault("keep_alive", settings.MODEL_KEEP_ALIVE)
        client = await self.get_client()
        try:
            resp = await client.post("/api/generate", json=payload)
            resp.raise_for_status()
            return resp.json()
        except httpx.ConnectError:
            raise OllamaClientError("Cannot reach Ollama.", status_code=503)
        except httpx.HTTPStatusError as e:
            raise OllamaClientError(f"Generate error: {e.response.text}", status_code=e.response.status_code)

    async def generate_stream(self, payload: Dict[str, Any]) -> AsyncGenerator[Dict[str, Any], None]:
        """Streaming text generation."""
        payload["stream"] = True
        payload.setdefault("keep_alive", settings.MODEL_KEEP_ALIVE)
        client = await self.get_client()
        try:
            async with client.stream("POST", "/api/generate", json=payload) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if line.strip():
                        try:
                            yield json.loads(line)
                        except json.JSONDecodeError:
                            continue
        except httpx.ConnectError:
            raise OllamaClientError("Cannot reach Ollama.", status_code=503)
        except httpx.HTTPStatusError as e:
            raise OllamaClientError(f"Generate stream error: {e.response.text}", status_code=e.response.status_code)

    async def embeddings(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Generate embeddings.

        Accepts either `input` (str or list) or legacy `prompt` (str). Uses the
        modern /api/embed endpoint (which expects `input`) and falls back to the
        legacy /api/embeddings endpoint (which expects a single `prompt`).
        """
        client = await self.get_client()
        text = payload.get("input")
        if text is None:
            text = payload.get("prompt")
        base = {k: v for k, v in payload.items() if k not in ("input", "prompt")}
        try:
            resp = await client.post("/api/embed", json={**base, "input": text})
            # A 404 can mean "model not found" (real error) or "endpoint missing"
            # (old Ollama, body is "404 page not found"). Only fall back on the latter.
            endpoint_missing = resp.status_code == 404 and "page not found" in resp.text.lower()
            if not endpoint_missing:
                resp.raise_for_status()
                return resp.json()

            # Legacy Ollama: endpoint missing; it only embeds one prompt per call
            texts = text if isinstance(text, list) else [text]
            vectors = []
            for t in texts:
                legacy = await client.post("/api/embeddings", json={**base, "prompt": t})
                legacy.raise_for_status()
                vectors.append(legacy.json().get("embedding", []))
            if isinstance(text, list):
                return {"model": payload.get("model"), "embeddings": vectors}
            return {"model": payload.get("model"), "embedding": vectors[0], "embeddings": vectors}
        except httpx.ConnectError:
            raise OllamaClientError("Cannot reach Ollama.", status_code=503)
        except httpx.HTTPStatusError as e:
            raise OllamaClientError(f"Embeddings error: {e.response.text}", status_code=e.response.status_code)

ollama_client = OllamaAsyncClient()
