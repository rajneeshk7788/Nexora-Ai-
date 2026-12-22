# ✨ Nexora AI - LLM Server Gateway & Studio

A high-performance, asynchronous FastAPI gateway for **Ollama** with full **OpenAI API compatibility**, SSE streaming, WebSockets, and a built-in modern **Studio Web UI**.

---

## 🚀 Key Features

- **Built-in Studio UI**: Full playground interface at `http://localhost:8000` with parameter sliders, quick prompts, and chat history.
- **OpenAI Compatible Endpoint**: Drop-in replacement at `/v1/chat/completions` and `/v1/models` — seamlessly connects with LangChain, LlamaIndex, Cursor, Next.js, and the official OpenAI SDKs.
- **Multimodal / Vision Ready**: Upload and analyze images directly using vision-capable models (e.g., `llava`, `llama3.2-vision`).
- **Streaming & WebSockets**: Server-Sent Events (SSE) and bidirectional WebSocket endpoint (`/ws/chat`) for ultra-low latency token generation.
- **Model Management**: Inspect available local Ollama models and trigger model pulls via API.

---

## 📋 Prerequisites

Before running the server, ensure you have:

1. **Python 3.10+** installed: [python.org](https://www.python.org/downloads/)
2. **Ollama** installed and running: [ollama.com](https://ollama.com/)
3. At least one model pulled in Ollama. For example:
   ```bash
   # Standard text model
   ollama pull llama3

   # Or multimodal / vision model
   ollama pull llava
   ```

---

## 🛠️ Quick Start

### 1. Open Terminal & Navigate to App Directory
```powershell
cd d:\Practice\python\llm-server\app
```

### 2. Create and Activate a Virtual Environment

**On Windows (PowerShell):**
```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
```
*(If PowerShell blocks script execution, run: `Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned`)*

**On Windows (Command Prompt):**
```cmd
python -m venv venv
venv\Scripts\activate.bat
```

**On macOS / Linux:**
```bash
python3 -m venv venv
source venv/bin/activate
```

---

### 3. Install Dependencies
```bash
pip install -r requirements.txt
```

---

### 4. Ensure Ollama is Running
In a separate terminal window or background service, start Ollama:
```bash
ollama serve
```

---

### 5. (Optional) Configure Environment Variables
You can create a `.env` file in the `app` directory to customize configurations:

```ini
# Ollama daemon address
OLLAMA_BASE_URL=http://127.0.0.1:11434

# Server settings
SERVER_HOST=0.0.0.0
SERVER_PORT=8000
SERVER_RELOAD=true

# Default model when none specified
DEFAULT_MODEL=llama3

# Request timeout in seconds
REQUEST_TIMEOUT=180.0

# Allowed CORS origins (* for all, or comma-separated URLs)
CORS_ORIGINS=*
```

---

### 6. Start the Server

You can run the server directly with Python or with Uvicorn:

**Option A: Direct Python (Easiest)**
```bash
python main.py
```

**Option B: Using Uvicorn**
```bash
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

---

## 🌐 Accessing the Application

Once started:

| Service | URL | Description |
| :--- | :--- | :--- |
| **Studio Web UI** | [http://localhost:8000](http://localhost:8000) | Interactive chat playground with sliders & image upload |
| **Interactive API Docs** | [http://localhost:8000/docs](http://localhost:8000/docs) | Swagger UI for testing all REST endpoints |
| **Alternative Docs** | [http://localhost:8000/redoc](http://localhost:8000/redoc) | ReDoc API specification |
| **Health Check** | [http://localhost:8000/health](http://localhost:8000/health) | Live status of Ollama connection |

---

## 💡 Using with OpenAI SDK

You can point existing OpenAI-compatible apps directly to Nexora AI:

### Python Example:
```python
from openai import OpenAI

client = OpenAI(
    base_url="http://localhost:8000/v1",
    api_key="ollama"  # Any string works (no API key required)
)

response = client.chat.completions.create(
    model="llama3",
    messages=[
        {"role": "system", "content": "You are a helpful assistant."},
        {"role": "user", "content": "Explain quantum computing in 2 sentences."}
    ],
    temperature=0.7,
    stream=True
)

for chunk in response:
    content = chunk.choices[0].delta.content or ""
    print(content, end="", flush=True)
```

### cURL Example:
```bash
curl http://localhost:8000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "llama3",
    "messages": [{"role": "user", "content": "Hello!"}],
    "stream": false
  }'
```

---

## 📁 Project Architecture

```
app/
├── client.py           # Async HTTP client wrapper for Ollama daemon
├── config.py           # Application settings loaded from environment/.env
├── main.py             # FastAPI entrypoint, lifespan, CORS, and static routing
├── requirements.txt    # Python dependencies
├── routes/
│   ├── chat.py         # Native chat endpoint (/api/chat) with SSE streaming
│   ├── health.py       # Health check endpoint (/health)
│   ├── models.py       # Model listing & pulling (/api/models)
│   ├── openai.py       # OpenAI-compatible router (/v1/chat/completions, /v1/models)
│   └── ws.py           # Bidirectional WebSocket chat (/ws/chat)
├── schemas/
│   ├── ollama.py       # Pydantic schemas for Ollama requests/responses
│   └── openai.py       # Pydantic schemas conforming to OpenAI format
└── static/
    ├── app.js          # Studio frontend logic & streaming handler
    ├── index.html      # Studio UI layout
    └── style.css       # Premium dark-mode styling
```

---

## ❓ Troubleshooting
- **`Error: listen tcp 127.0.0.1:11434: bind: Only one usage of each socket address is normally permitted`**:
  - This is completely normal on Windows! It means Ollama is **already running** in the background (as a Windows system tray app). You do not need to run `ollama serve` again.
- **Status shows "Disconnected"**:
  - Make sure Ollama is running (`ollama serve` or check your Windows system tray for the Ollama icon).
  - Verify that `http://127.0.0.1:11434` is accessible in your browser.
- **"No models available" in dropdown**:
  - Pull a model using `ollama pull <model_name>` in your terminal (e.g. `ollama pull llama3`).
  - Refresh the Studio UI page.
- **Port 8000 already in use**:
  - Specify another port: `uvicorn main:app --port 8080 --reload` or edit `SERVER_PORT` in `.env`.
