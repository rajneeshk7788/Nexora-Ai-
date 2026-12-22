import json
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
try:
    from ..client import ollama_client, OllamaClientError
    from ..schemas.ollama import PullModelRequest
except (ImportError, ValueError):
    from client import ollama_client, OllamaClientError
    from schemas.ollama import PullModelRequest

router = APIRouter(prefix="/api/models", tags=["Models"])

@router.get("")
@router.get("/")
async def list_models():
    """List all installed Ollama models with formatting and details."""
    try:
        models = await ollama_client.list_models()
        return {
            "total": len(models),
            "models": models
        }
    except OllamaClientError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e))

@router.get("/{model_name:path}")
async def get_model_details(model_name: str):
    """Retrieve details and Modelfile for a specific model."""
    try:
        details = await ollama_client.show_model(model_name)
        return details
    except OllamaClientError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e))

@router.post("/pull")
async def pull_model(req: PullModelRequest):
    """Download/pull a model from the Ollama library with progress."""
    if not req.stream:
        try:
            last_status = {}
            async for chunk in ollama_client.pull_model(req.name, req.insecure):
                last_status = chunk
            return {"status": "success", "model": req.name, "result": last_status}
        except OllamaClientError as e:
            raise HTTPException(status_code=e.status_code, detail=str(e))

    async def event_generator():
        try:
            async for chunk in ollama_client.pull_model(req.name, req.insecure):
                yield f"data: {json.dumps(chunk)}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")

@router.delete("/{model_name:path}")
async def delete_model(model_name: str):
    """Delete a local model."""
    try:
        success = await ollama_client.delete_model(model_name)
        return {"status": "deleted", "model": model_name, "success": success}
    except OllamaClientError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e))
