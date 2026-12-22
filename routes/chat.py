import json
import logging
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
try:
    from ..client import ollama_client, OllamaClientError
    from ..schemas.ollama import ChatRequest, GenerateRequest, EmbeddingRequest
    from ..config import settings
except (ImportError, ValueError):
    from client import ollama_client, OllamaClientError
    from schemas.ollama import ChatRequest, GenerateRequest, EmbeddingRequest
    from config import settings

logger = logging.getLogger("llm-server.chat")
router = APIRouter(prefix="/api", tags=["Chat & Generation"])

def _clean_image_data(img_str: str) -> str:
    """Ensure image string is pure base64 without data URI prefix."""
    if not isinstance(img_str, str):
        return ""
    if "," in img_str and img_str.strip().startswith("data:image/"):
        return img_str.split(",", 1)[1].strip()
    return img_str.strip()

@router.post("/chat")
async def chat_endpoint(req: ChatRequest, request: Request):
    """
    Multi-turn conversation chat endpoint.
    Supports both standard JSON and real-time Server-Sent Events (SSE) streaming.
    Supports multimodal vision models with base64 image attachments.
    """
    model = req.model or settings.DEFAULT_MODEL
    payload = req.model_dump(exclude_none=True)
    payload["model"] = model

    # Sanitize image payloads for Ollama
    if "messages" in payload:
        for msg in payload["messages"]:
            if "images" in msg and isinstance(msg["images"], list):
                msg["images"] = [_clean_image_data(img) for img in msg["images"] if img]

    if not req.stream:
        try:
            return await ollama_client.chat(payload)
        except OllamaClientError as e:
            raise HTTPException(status_code=e.status_code, detail=str(e))

    async def sse_generator():
        try:
            async for chunk in ollama_client.chat_stream(payload):
                yield f"data: {json.dumps(chunk)}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            logger.error(f"Error in chat stream: {e}")
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        sse_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )

@router.post("/generate")
async def generate_endpoint(req: GenerateRequest):
    """
    Single-prompt text generation endpoint.
    Supports single JSON response or real-time streaming.
    """
    model = req.model or settings.DEFAULT_MODEL
    payload = req.model_dump(exclude_none=True)
    payload["model"] = model

    if not req.stream:
        try:
            return await ollama_client.generate(payload)
        except OllamaClientError as e:
            raise HTTPException(status_code=e.status_code, detail=str(e))

    async def sse_generator():
        try:
            async for chunk in ollama_client.generate_stream(payload):
                yield f"data: {json.dumps(chunk)}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            logger.error(f"Error in generate stream: {e}")
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        sse_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )

@router.post("/embeddings")
async def embeddings_endpoint(req: EmbeddingRequest):
    """Generate vector embeddings for input text."""
    model = req.model or settings.DEFAULT_MODEL
    payload = req.model_dump(exclude_none=True)
    payload["model"] = model
    
    # Handle input vs prompt mapping for backwards compatibility
    if "input" in payload and "prompt" not in payload:
        payload["prompt"] = payload["input"]

    try:
        return await ollama_client.embeddings(payload)
    except OllamaClientError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e))
