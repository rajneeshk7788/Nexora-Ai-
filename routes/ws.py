import json
import logging
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
try:
    from ..client import ollama_client
    from ..config import settings
except (ImportError, ValueError):
    from client import ollama_client
    from config import settings

logger = logging.getLogger("llm-server.ws")
router = APIRouter(prefix="/ws", tags=["WebSocket"])

@router.websocket("/chat")
async def websocket_chat_endpoint(websocket: WebSocket):
    """
    WebSocket endpoint for real-time bidirectional conversation.
    Client sends JSON: {"messages": [...], "model": "...", "temperature": 0.7}
    Server streams JSON frames: {"type": "token", "content": "..."}
    On completion: {"type": "done", "total_duration": ...}
    """
    await websocket.accept()
    logger.info("WebSocket client connected")

    try:
        while True:
            data_text = await websocket.receive_text()
            try:
                payload = json.loads(data_text)
            except json.JSONDecodeError:
                await websocket.send_json({"type": "error", "message": "Invalid JSON format"})
                continue

            model = payload.get("model") or settings.DEFAULT_MODEL
            messages = payload.get("messages", [])
            options = dict(payload.get("options") or {})
            # Accept common sampling params at the top level too (explicit `options` wins)
            for key, ollama_key in (
                ("temperature", "temperature"),
                ("top_p", "top_p"),
                ("max_tokens", "num_predict"),
                ("num_ctx", "num_ctx"),
            ):
                if payload.get(key) is not None:
                    options.setdefault(ollama_key, payload[key])

            if not messages:
                # Check for single prompt
                prompt = payload.get("prompt")
                if prompt:
                    messages = [{"role": "user", "content": prompt}]
                else:
                    await websocket.send_json({"type": "error", "message": "Missing 'messages' or 'prompt'"})
                    continue

            ollama_payload = {
                "model": model,
                "messages": messages,
                "options": options
            }

            try:
                async for chunk in ollama_client.chat_stream(ollama_payload):
                    text = chunk.get("message", {}).get("content", "")
                    is_done = chunk.get("done", False)

                    if text:
                        await websocket.send_json({
                            "type": "token",
                            "content": text
                        })

                    if is_done:
                        await websocket.send_json({
                            "type": "done",
                            "eval_count": chunk.get("eval_count", 0),
                            "eval_duration": chunk.get("eval_duration", 0),
                            "total_duration": chunk.get("total_duration", 0)
                        })
                        break
            except Exception as e:
                logger.error(f"WebSocket generation error: {e}")
                await websocket.send_json({"type": "error", "message": str(e)})

    except WebSocketDisconnect:
        logger.info("WebSocket client disconnected")
    except Exception as e:
        logger.error(f"WebSocket unexpected error: {e}")
