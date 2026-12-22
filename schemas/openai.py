import time
from typing import List, Optional, Dict, Any, Union
from pydantic import BaseModel, Field

class OpenAIMessage(BaseModel):
    role: str
    content: Union[str, List[Dict[str, Any]]]
    name: Optional[str] = None

class OpenAIChatRequest(BaseModel):
    model: str = Field(..., description="Model ID to use")
    messages: List[OpenAIMessage]
    temperature: Optional[float] = Field(None, ge=0.0, le=2.0)
    top_p: Optional[float] = Field(None, ge=0.0, le=1.0)
    n: Optional[int] = 1
    stream: Optional[bool] = False
    stop: Optional[Union[str, List[str]]] = None
    max_tokens: Optional[int] = None
    presence_penalty: Optional[float] = None
    frequency_penalty: Optional[float] = None
    response_format: Optional[Dict[str, Any]] = None
    user: Optional[str] = None

class OpenAIChoiceMessage(BaseModel):
    role: str = "assistant"
    content: str

class OpenAIChoice(BaseModel):
    index: int = 0
    message: OpenAIChoiceMessage
    finish_reason: Optional[str] = "stop"

class OpenAIUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0

class OpenAIChatResponse(BaseModel):
    id: str
    object: str = "chat.completion"
    created: int = Field(default_factory=lambda: int(time.time()))
    model: str
    choices: List[OpenAIChoice]
    usage: OpenAIUsage

class OpenAIDelta(BaseModel):
    role: Optional[str] = None
    content: Optional[str] = None

class OpenAIStreamChoice(BaseModel):
    index: int = 0
    delta: OpenAIDelta
    finish_reason: Optional[str] = None

class OpenAIStreamResponse(BaseModel):
    id: str
    object: str = "chat.completion.chunk"
    created: int = Field(default_factory=lambda: int(time.time()))
    model: str
    choices: List[OpenAIStreamChoice]

class OpenAIModel(BaseModel):
    id: str
    object: str = "model"
    created: int = Field(default_factory=lambda: int(time.time()))
    owned_by: str = "ollama"

class OpenAIModelList(BaseModel):
    object: str = "list"
    data: List[OpenAIModel]

class OpenAIEmbeddingRequest(BaseModel):
    model: str
    input: Union[str, List[str]]
    user: Optional[str] = None

class OpenAIEmbeddingData(BaseModel):
    object: str = "embedding"
    index: int
    embedding: List[float]

class OpenAIEmbeddingResponse(BaseModel):
    object: str = "list"
    data: List[OpenAIEmbeddingData]
    model: str
    usage: OpenAIUsage
