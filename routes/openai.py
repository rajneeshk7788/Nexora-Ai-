import time
import uuid
import json
import logging
from typing import List, Dict, Any, Optional, Union
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

try:
    from ..client import ollama_client, OllamaClientError
    from ..schemas.openai import (
        OpenAIChatRequest,
        OpenAIChatResponse,
        OpenAIChoice,
        OpenAIChoiceMessage,
        OpenAIUsage,
        OpenAIStreamResponse,
        OpenAIStreamChoice,
        OpenAIDelta,
        OpenAIModelList,
        OpenAIModel,
        OpenAIEmbeddingRequest,
        OpenAIEmbeddingResponse,
        OpenAIEmbeddingData
    )
except (ImportError, ValueError):
    from client import ollama_client, OllamaClientError
    from schemas.openai import (
        OpenAIChatRequest,
        OpenAIChatResponse,
        OpenAIChoice,
        OpenAIChoiceMessage,
        OpenAIUsage,
        OpenAIStreamResponse,
        OpenAIStreamChoice,
        OpenAIDelta,
        OpenAIModelList,
        OpenAIModel,
        OpenAIEmbeddingRequest,
        OpenAIEmbeddingResponse,
        OpenAIEmbeddingData
    )

logger = logging.getLogger("llm-server.openai")
router = APIRouter(prefix="/v1", tags=["OpenAI Compatible"])


def _map_response_format(response_format: Optional[Dict[str, Any]]) -> Union[str, Dict[str, Any], None]:
    """Translate OpenAI `response_format` to Ollama `format` ("json" or a JSON schema)."""
    if not response_format:
        return None
    fmt_type = response_format.get("type")
    if fmt_type == "json_object":
        return "json"
    if fmt_type == "json_schema":
        schema = (response_format.get("json_schema") or {}).get("schema")
        return schema or "json"
    return None  # "text" or unknown: plain output


def _map_finish_reason(done_reason: Optional[str]) -> str:
    """Translate Ollama `done_reason` to OpenAI `finish_reason`."""
    return "length" if done_reason == "length" else "stop"

@router.get("/models", response_model=OpenAIModelList)
async def list_openai_models():
    """OpenAI-compatible model listing."""
    try:
        raw_models = await ollama_client.list_models()
        data = []
        for m in raw_models:
            data.append(OpenAIModel(
                id=m.get("name", "unknown"),
                object="model",
                created=int(time.time()),
                owned_by="ollama"
            ))
        return OpenAIModelList(object="list", data=data)
    except OllamaClientError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e))

@router.post("/chat/completions")
async def chat_completions(req: OpenAIChatRequest):
    """
    OpenAI-compatible /v1/chat/completions endpoint.
    Plug and play with official OpenAI SDK, LangChain, Vercel AI SDK, Continue, etc.
    """
    req_id = f"chatcmpl-{uuid.uuid4().hex[:12]}"
    created_ts = int(time.time())

    # Build Ollama options from OpenAI parameters
    options: Dict[str, Any] = {}
    if req.temperature is not None:
        options["temperature"] = req.temperature
    if req.top_p is not None:
        options["top_p"] = req.top_p
    if req.max_tokens is not None:
        options["num_predict"] = req.max_tokens
    if req.stop is not None:
        options["stop"] = [req.stop] if isinstance(req.stop, str) else req.stop
    if req.frequency_penalty is not None:
        options["repeat_penalty"] = 1.0 + req.frequency_penalty

    # Map messages (supports text and multimodal image_url)
    ollama_messages = []
    for m in req.messages:
        msg_dict = {"role": m.role}
        if isinstance(m.content, str):
            msg_dict["content"] = m.content
        elif isinstance(m.content, list):
            text_parts = []
            images = []
            for part in m.content:
                if isinstance(part, dict):
                    if part.get("type") == "text":
                        text_parts.append(part.get("text", ""))
                    elif part.get("type") == "image_url":
                        img_url = part.get("image_url", {}).get("url", "")
                        if img_url:
                            if "," in img_url and "base64" in img_url.split(",")[0]:
                                images.append(img_url.split(",", 1)[1])
                            else:
                                images.append(img_url)
            msg_dict["content"] = "\n".join(text_parts)
            if images:
                msg_dict["images"] = images
        else:
            msg_dict["content"] = str(m.content or "")
        ollama_messages.append(msg_dict)

    payload = {
        "model": req.model,
        "messages": ollama_messages,
        "options": options if options else None,
        "format": _map_response_format(req.response_format)
    }
    # Clean none keys
    payload = {k: v for k, v in payload.items() if v is not None}

    # Non-streaming response
    if not req.stream:
        try:
            result = await ollama_client.chat(payload)
            message_content = result.get("message", {}).get("content", "")
            
            prompt_tokens = result.get("prompt_eval_count", 0)
            completion_tokens = result.get("eval_count", 0)

            return OpenAIChatResponse(
                id=req_id,
                object="chat.completion",
                created=created_ts,
                model=req.model,
                choices=[
                    OpenAIChoice(
                        index=0,
                        message=OpenAIChoiceMessage(role="assistant", content=message_content),
                        finish_reason=_map_finish_reason(result.get("done_reason"))
                    )
                ],
                usage=OpenAIUsage(
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    total_tokens=prompt_tokens + completion_tokens
                )
            )
        except OllamaClientError as e:
            raise HTTPException(status_code=e.status_code, detail=str(e))

    # Streaming response (SSE)
    async def openai_sse_generator():
        try:
            # First chunk sends role="assistant"
            first_chunk = OpenAIStreamResponse(
                id=req_id,
                model=req.model,
                created=created_ts,
                choices=[OpenAIStreamChoice(index=0, delta=OpenAIDelta(role="assistant", content=""), finish_reason=None)]
            )
            yield f"data: {first_chunk.model_dump_json()}\n\n"

            async for chunk in ollama_client.chat_stream(payload):
                text = chunk.get("message", {}).get("content", "")
                is_done = chunk.get("done", False)

                if text:
                    stream_chunk = OpenAIStreamResponse(
                        id=req_id,
                        model=req.model,
                        created=created_ts,
                        choices=[OpenAIStreamChoice(index=0, delta=OpenAIDelta(content=text), finish_reason=None)]
                    )
                    yield f"data: {stream_chunk.model_dump_json()}\n\n"

                if is_done:
                    end_chunk = OpenAIStreamResponse(
                        id=req_id,
                        model=req.model,
                        created=created_ts,
                        choices=[OpenAIStreamChoice(index=0, delta=OpenAIDelta(), finish_reason=_map_finish_reason(chunk.get("done_reason")))]
                    )
                    yield f"data: {end_chunk.model_dump_json()}\n\n"
                    break

            yield "data: [DONE]\n\n"
        except Exception as e:
            logger.error(f"Error during OpenAI streaming: {e}")
            yield f"data: {json.dumps({'error': {'message': str(e), 'type': 'server_error'}})}\n\n"
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        openai_sse_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )

@router.post("/embeddings", response_model=OpenAIEmbeddingResponse)
async def create_embeddings(req: OpenAIEmbeddingRequest):
    """OpenAI-compatible embedding endpoint."""
    inputs = [req.input] if isinstance(req.input, str) else req.input
    if not inputs:
        raise HTTPException(status_code=400, detail="'input' must not be empty")

    try:
        res = await ollama_client.embeddings({"model": req.model, "input": inputs})
    except OllamaClientError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e))

    vectors = res.get("embeddings") or ([res["embedding"]] if res.get("embedding") else [])
    if len(vectors) != len(inputs):
        raise HTTPException(
            status_code=502,
            detail=f"Ollama returned {len(vectors)} embeddings for {len(inputs)} inputs"
        )

    data_list = [
        OpenAIEmbeddingData(object="embedding", index=idx, embedding=vec)
        for idx, vec in enumerate(vectors)
    ]
    total_tokens = res.get("prompt_eval_count", 0) or 0

    return OpenAIEmbeddingResponse(
        object="list",
        data=data_list,
        model=req.model,
        usage=OpenAIUsage(prompt_tokens=total_tokens, completion_tokens=0, total_tokens=total_tokens)
    )
