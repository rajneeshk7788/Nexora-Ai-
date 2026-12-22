from typing import List, Optional, Dict, Any, Union
from pydantic import BaseModel, Field

class ChatMessage(BaseModel):
    role: str = Field(..., description="Role of the message author: 'system', 'user', 'assistant'")
    content: Optional[str] = Field("", description="The content of the message")
    images: Optional[List[str]] = Field(None, description="List of base64-encoded images for multimodal models")

class ChatRequest(BaseModel):
    model: Optional[str] = Field(None, description="Ollama model name, e.g. 'interview-copilot:perfect'")
    messages: List[ChatMessage] = Field(..., description="The list of messages in the conversation")
    stream: bool = Field(False, description="Whether to stream the response as NDJSON or SSE")
    format: Optional[Union[str, Dict[str, Any]]] = Field(None, description="Optional format, e.g., 'json'")
    options: Optional[Dict[str, Any]] = Field(None, description="Model parameters like temperature, top_p, num_ctx")
    keep_alive: Optional[str] = Field(None, description="How long to keep the model loaded in memory, e.g. '5m'")

class GenerateRequest(BaseModel):
    model: Optional[str] = Field(None, description="Ollama model name")
    prompt: str = Field(..., description="Prompt to generate completion for")
    system: Optional[str] = Field(None, description="System message to override model default")
    stream: bool = Field(False, description="Stream the response")
    format: Optional[Union[str, Dict[str, Any]]] = Field(None, description="Output format, e.g., 'json'")
    options: Optional[Dict[str, Any]] = Field(None, description="Parameters: temperature, num_predict, etc.")
    raw: bool = Field(False, description="If true, no prompt formatting is applied")
    keep_alive: Optional[str] = Field(None, description="Memory keep-alive duration")

class PullModelRequest(BaseModel):
    name: str = Field(..., description="Name of the model to download/pull from Ollama library")
    insecure: bool = Field(False, description="Allow insecure connections")
    stream: bool = Field(False, description="Stream the pull progress")

class EmbeddingRequest(BaseModel):
    model: Optional[str] = Field(None, description="Model name to compute embeddings with")
    prompt: Optional[str] = Field(None, description="Text prompt for embedding")
    input: Optional[Union[str, List[str]]] = Field(None, description="Input string or list of strings")
