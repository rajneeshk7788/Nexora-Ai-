// State
let conversationHistory = [];
let abortController = null;
let isGenerating = false;

// DOM Elements
const statusBadge = document.getElementById("statusBadge");
const statusDot = document.getElementById("statusDot");
const statusText = document.getElementById("statusText");
const modelSelect = document.getElementById("modelSelect");
const activeModelName = document.getElementById("activeModelName");
const tempRange = document.getElementById("tempRange");
const tempVal = document.getElementById("tempVal");
const topPRange = document.getElementById("topPRange");
const topPVal = document.getElementById("topPVal");
const maxTokensRange = document.getElementById("maxTokensRange");
const maxTokensVal = document.getElementById("maxTokensVal");
const systemPrompt = document.getElementById("systemPrompt");
const messagesList = document.getElementById("messagesList");
const chatInput = document.getElementById("chatInput");
const sendBtn = document.getElementById("sendBtn");
const stopBtn = document.getElementById("stopBtn");
const clearChatBtn = document.getElementById("clearChatBtn");
const generationState = document.getElementById("generationState");
const tokenCountEl = document.getElementById("tokenCount");
const tokenSpeedEl = document.getElementById("tokenSpeed");
const elapsedTimeEl = document.getElementById("elapsedTime");

// Tab Navigation
const tabPlaygroundBtn = document.getElementById("tabPlaygroundBtn");
const tabDocsBtn = document.getElementById("tabDocsBtn");
const playgroundTab = document.getElementById("playgroundTab");
const docsTab = document.getElementById("docsTab");

tabPlaygroundBtn.addEventListener("click", (e) => {
  e.preventDefault();
  tabPlaygroundBtn.classList.add("active");
  tabDocsBtn.classList.remove("active");
  playgroundTab.classList.add("active");
  docsTab.classList.remove("active");
});

tabDocsBtn.addEventListener("click", (e) => {
  e.preventDefault();
  tabDocsBtn.classList.add("active");
  tabPlaygroundBtn.classList.remove("active");
  docsTab.classList.add("active");
  playgroundTab.classList.remove("active");
});

// Slider handlers
tempRange.addEventListener("input", (e) => tempVal.textContent = e.target.value);
topPRange.addEventListener("input", (e) => topPVal.textContent = e.target.value);
maxTokensRange.addEventListener("input", (e) => maxTokensVal.textContent = e.target.value);

// Quick prompts
document.querySelectorAll(".quick-btn[data-prompt]").forEach((btn) => {
  btn.addEventListener("click", () => {
    chatInput.value = btn.getAttribute("data-prompt");
    chatInput.focus();
    autoResizeInput();
  });
});

// Auto-grow textarea
function autoResizeInput() {
  chatInput.style.height = "auto";
  chatInput.style.height = Math.min(chatInput.scrollHeight, 160) + "px";
}
chatInput.addEventListener("input", autoResizeInput);

// Enter key submit (Shift+Enter for newline)
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    if (!isGenerating && chatInput.value.trim()) {
      handleSend();
    }
  }
});

sendBtn.addEventListener("click", () => {
  if (!isGenerating && chatInput.value.trim()) {
    handleSend();
  }
});

stopBtn.addEventListener("click", () => {
  if (abortController) {
    abortController.abort();
  }
});

clearChatBtn.addEventListener("click", () => {
  conversationHistory = [];
  messagesList.innerHTML = `
    <div class="message assistant">
      <div class="avatar">✨</div>
      <div class="message-bubble">Conversation cleared. What would you like to explore next?</div>
    </div>
  `;
  resetMetrics();
});

function resetMetrics() {
  tokenCountEl.textContent = "0 tokens";
  tokenSpeedEl.textContent = "0 tok/s";
  elapsedTimeEl.textContent = "0.0s";
}

// Fetch health & models
async function initServerState() {
  try {
    const res = await fetch("/health");
    const health = await res.json();

    if (health.ollama && health.ollama.status === "connected") {
      statusDot.className = "status-dot connected";
      statusText.textContent = "Ollama Active";
    } else {
      statusDot.className = "status-dot disconnected";
      statusText.textContent = "Ollama Offline";
    }

    // Populate models
    const modelsRes = await fetch("/api/models");
    const modelsData = await modelsRes.json();
    modelSelect.innerHTML = "";

    if (modelsData.models && modelsData.models.length > 0) {
      modelsData.models.forEach((m) => {
        const opt = document.createElement("option");
        opt.value = m.name;
        opt.textContent = `${m.name} (${m.details?.parameter_size || 'N/A'})`;
        modelSelect.appendChild(opt);
      });

      // Default selection priority
      const defaultCandidate = health.default_model || "interview-copilot:perfect";
      const hasDefault = modelsData.models.some((m) => m.name === defaultCandidate);
      if (hasDefault) {
        modelSelect.value = defaultCandidate;
      }
      activeModelName.textContent = modelSelect.value;
    } else {
      modelSelect.innerHTML = "<option value=''>No models found in Ollama</option>";
      activeModelName.textContent = "None";
    }
  } catch (err) {
    statusDot.className = "status-dot disconnected";
    statusText.textContent = "Server Error";
    console.error("Health check error:", err);
  }
}

modelSelect.addEventListener("change", () => {
  activeModelName.textContent = modelSelect.value;
});

// Send Chat Message
async function handleSend() {
  const userText = chatInput.value.trim();
  const selectedModel = modelSelect.value;
  if (!userText || !selectedModel) return;

  // Add User Message to UI
  appendMessage("user", userText);
  chatInput.value = "";
  autoResizeInput();

  // Create Assistant Message container with streaming cursor
  const assistantBubble = appendMessage("assistant", "");
  const cursor = document.createElement("span");
  cursor.className = "cursor-blink";
  assistantBubble.appendChild(cursor);

  // Prepare conversation payload
  conversationHistory.push({ role: "user", content: userText });
  const messagesPayload = [];

  const sys = systemPrompt.value.trim();
  if (sys) {
    messagesPayload.push({ role: "system", content: sys });
  }
  messagesPayload.push(...conversationHistory);

  // UI state for generation
  isGenerating = true;
  generationState.textContent = "Generating...";
  sendBtn.style.display = "none";
  stopBtn.style.display = "flex";
  abortController = new AbortController();

  let receivedText = "";
  let tokenCount = 0;
  const startTime = performance.now();
  let timerInterval = setInterval(() => {
    const elapsed = (performance.now() - startTime) / 1000;
    elapsedTimeEl.textContent = elapsed.toFixed(1) + "s";
    if (elapsed > 0 && tokenCount > 0) {
      tokenSpeedEl.textContent = (tokenCount / elapsed).toFixed(1) + " tok/s";
    }
  }, 100);

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: abortController.signal,
      body: JSON.stringify({
        model: selectedModel,
        messages: messagesPayload,
        stream: true,
        options: {
          temperature: parseFloat(tempRange.value),
          top_p: parseFloat(topPRange.value),
          num_predict: parseInt(maxTokensRange.value, 10)
        }
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Server returned status ${response.status}: ${errText}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n\n");
      buffer = lines.pop(); // keep remainder

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;

        const dataStr = trimmed.slice(5).trim();
        if (dataStr === "[DONE]") {
          break;
        }

        try {
          const parsed = JSON.parse(dataStr);
          if (parsed.error) {
            throw new Error(parsed.error);
          }

          const token = parsed.message?.content || "";
          if (token) {
            receivedText += token;
            tokenCount++;
            tokenCountEl.textContent = `${tokenCount} tokens`;
            assistantBubble.textContent = receivedText;
            assistantBubble.appendChild(cursor);
            messagesList.scrollTop = messagesList.scrollHeight;
          }

          if (parsed.eval_count) {
            tokenCount = parsed.eval_count;
            tokenCountEl.textContent = `${tokenCount} tokens`;
          }
        } catch (e) {
          console.warn("Parse error for chunk:", dataStr, e);
        }
      }
    }
  } catch (err) {
    if (err.name === "AbortError") {
      receivedText += " [Generation stopped by user]";
    } else {
      receivedText += `\n[Error: ${err.message}]`;
    }
    assistantBubble.textContent = receivedText;
  } finally {
    clearInterval(timerInterval);
    if (cursor.parentNode) cursor.remove();
    isGenerating = false;
    generationState.textContent = "Idle";
    sendBtn.style.display = "flex";
    stopBtn.style.display = "none";
    abortController = null;

    if (receivedText.trim()) {
      conversationHistory.push({ role: "assistant", content: receivedText });
    }
    messagesList.scrollTop = messagesList.scrollHeight;
  }
}

function appendMessage(role, text) {
  const msgDiv = document.createElement("div");
  msgDiv.className = `message ${role}`;

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = role === "user" ? "👤" : "✨";

  const bubble = document.createElement("div");
  bubble.className = "message-bubble";
  bubble.textContent = text;

  msgDiv.appendChild(avatar);
  msgDiv.appendChild(bubble);
  messagesList.appendChild(msgDiv);
  messagesList.scrollTop = messagesList.scrollHeight;
  return bubble;
}

function copySnippet(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return;
  navigator.clipboard.writeText(el.innerText).then(() => {
    alert("Snippet copied to clipboard!");
  });
}

// Startup
initServerState();
