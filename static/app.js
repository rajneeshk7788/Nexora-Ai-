// State
let conversationHistory = [];
let abortController = null;
let isGenerating = false;
let attachedImages = []; // Array of { id, dataUrl, base64, name }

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

// Image / Upload Elements
const chatInputArea = document.getElementById("chatInputArea");
const imageUploadInput = document.getElementById("imageUploadInput");
const imagePreviewContainer = document.getElementById("imagePreviewContainer");
const imageModal = document.getElementById("imageModal");
const modalImg = document.getElementById("modalImg");
const modalClose = document.getElementById("modalClose");

// Tab Navigation
const tabPlaygroundBtn = document.getElementById("tabPlaygroundBtn");
const tabCalendarBtn = document.getElementById("tabCalendarBtn");
const tabDocsBtn = document.getElementById("tabDocsBtn");
const playgroundTab = document.getElementById("playgroundTab");
const calendarTab = document.getElementById("calendarTab");
const docsTab = document.getElementById("docsTab");

function switchTab(target) {
  [tabPlaygroundBtn, tabCalendarBtn, tabDocsBtn].forEach((btn) => btn && btn.classList.remove("active"));
  [playgroundTab, calendarTab, docsTab].forEach((tab) => tab && tab.classList.remove("active"));

  if (target === "playground") {
    tabPlaygroundBtn && tabPlaygroundBtn.classList.add("active");
    playgroundTab && playgroundTab.classList.add("active");
  } else if (target === "calendar") {
    tabCalendarBtn && tabCalendarBtn.classList.add("active");
    calendarTab && calendarTab.classList.add("active");
    renderCalendar();
  } else if (target === "docs") {
    tabDocsBtn && tabDocsBtn.classList.add("active");
    docsTab && docsTab.classList.add("active");
  }
}

tabPlaygroundBtn && tabPlaygroundBtn.addEventListener("click", (e) => {
  e.preventDefault();
  switchTab("playground");
});

tabCalendarBtn && tabCalendarBtn.addEventListener("click", (e) => {
  e.preventDefault();
  switchTab("calendar");
});

tabDocsBtn && tabDocsBtn.addEventListener("click", (e) => {
  e.preventDefault();
  switchTab("docs");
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
    if (!isGenerating && (chatInput.value.trim() || attachedImages.length > 0)) {
      handleSend();
    }
  }
});

sendBtn.addEventListener("click", () => {
  if (!isGenerating && (chatInput.value.trim() || attachedImages.length > 0)) {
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
  attachedImages = [];
  renderImagePreviews();
  messagesList.innerHTML = `
    <div class="message assistant">
      <div class="avatar">✨</div>
      <div class="message-bubble">
        <div class="bubble-text">Conversation cleared. What would you like to explore next?</div>
      </div>
    </div>
  `;
  resetMetrics();
});

function resetMetrics() {
  tokenCountEl.textContent = "0 tokens";
  tokenSpeedEl.textContent = "0 tok/s";
  elapsedTimeEl.textContent = "0.0s";
}

// ----------------------------------------------------
// Image Upload, Paste (Ctrl+V) & Drag-and-Drop Handling
// ----------------------------------------------------
function handleFiles(files) {
  if (!files || files.length === 0) return;
  Array.from(files).forEach((file) => {
    if (!file.type.startsWith("image/")) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      const imageObj = {
        id: "img_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
        dataUrl: dataUrl,
        base64: base64,
        name: file.name || "Screenshot"
      };
      attachedImages.push(imageObj);
      renderImagePreviews();
    };
    reader.readAsDataURL(file);
  });
}

function renderImagePreviews() {
  if (attachedImages.length === 0) {
    imagePreviewContainer.style.display = "none";
    imagePreviewContainer.innerHTML = "";
    return;
  }

  imagePreviewContainer.style.display = "flex";
  imagePreviewContainer.innerHTML = "";

  attachedImages.forEach((img) => {
    const card = document.createElement("div");
    card.className = "preview-thumb-card";
    card.title = img.name;

    const imgEl = document.createElement("img");
    imgEl.src = img.dataUrl;

    const removeBtn = document.createElement("div");
    removeBtn.className = "preview-remove-btn";
    removeBtn.innerHTML = "&times;";
    removeBtn.title = "Remove";
    removeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      attachedImages = attachedImages.filter((item) => item.id !== img.id);
      renderImagePreviews();
    });

    card.appendChild(imgEl);
    card.appendChild(removeBtn);
    imagePreviewContainer.appendChild(card);
  });
}

// File Input Picker
if (imageUploadInput) {
  imageUploadInput.addEventListener("change", (e) => {
    handleFiles(e.target.files);
    imageUploadInput.value = "";
  });
}

// Global Paste Listener (Paste screenshot directly with Ctrl+V)
window.addEventListener("paste", (e) => {
  const clipboardData = e.clipboardData || window.clipboardData;
  if (!clipboardData) return;

  const items = clipboardData.items;
  const imageFiles = [];
  for (let i = 0; i < items.length; i++) {
    if (items[i].type.indexOf("image") !== -1) {
      const file = items[i].getAsFile();
      if (file) {
        imageFiles.push(file);
      }
    }
  }

  if (imageFiles.length > 0) {
    handleFiles(imageFiles);
    chatInput.focus();
  }
});

// Drag & Drop Handling on Chat Input Area
if (chatInputArea) {
  ["dragenter", "dragover"].forEach((eventName) => {
    chatInputArea.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      chatInputArea.classList.add("drag-over");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    chatInputArea.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      chatInputArea.classList.remove("drag-over");
    });
  });

  chatInputArea.addEventListener("drop", (e) => {
    if (e.dataTransfer && e.dataTransfer.files) {
      handleFiles(e.dataTransfer.files);
    }
  });
}

// Image Lightbox Modal
function openModal(src) {
  modalImg.src = src;
  imageModal.style.display = "flex";
}

if (modalClose) {
  modalClose.addEventListener("click", () => {
    imageModal.style.display = "none";
    modalImg.src = "";
  });
}

if (imageModal) {
  imageModal.addEventListener("click", (e) => {
    if (e.target === imageModal) {
      imageModal.style.display = "none";
      modalImg.src = "";
    }
  });
}

// ----------------------------------------------------
// Health & Models Initializer
// ----------------------------------------------------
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

    // Load Models
    let modelsList = [];
    try {
      const modelsRes = await fetch("/api/models");
      if (modelsRes.ok) {
        const modelsData = await modelsRes.json();
        if (Array.isArray(modelsData)) {
          modelsList = modelsData;
        } else if (modelsData && Array.isArray(modelsData.models)) {
          modelsList = modelsData.models;
        }
      }
    } catch (mErr) {
      console.warn("Could not fetch /api/models, checking health fallback:", mErr);
    }

    // Fallback to health check models if empty
    if (modelsList.length === 0 && health.available_models && health.available_models.length > 0) {
      modelsList = health.available_models.map((m) => (typeof m === "string" ? { name: m } : m));
    }

    modelSelect.innerHTML = "";
    if (modelsList.length > 0) {
      const names = modelsList.map((m) => (typeof m === "string" ? m : m.name));
      // Prefer the server's configured default model; otherwise the first one listed
      const preferred = names.includes(health.default_model) ? health.default_model : names[0];
      names.forEach((modelName) => {
        const opt = document.createElement("option");
        opt.value = modelName;
        opt.textContent = modelName;
        if (modelName === preferred) opt.selected = true;
        modelSelect.appendChild(opt);
      });
      if (activeModelName) activeModelName.textContent = modelSelect.value;
    } else {
      modelSelect.innerHTML = `<option value="">No models installed</option>`;
      if (activeModelName) activeModelName.textContent = "None";
    }
  } catch (err) {
    statusDot.className = "status-dot disconnected";
    statusText.textContent = "Server Error";
    console.error("Health check error:", err);
  }
}

modelSelect.addEventListener("change", () => {
  if (activeModelName) activeModelName.textContent = modelSelect.value;
});

// ----------------------------------------------------
// Chat Handling & Streaming Generation
// ----------------------------------------------------
async function handleSend() {
  const userText = chatInput.value.trim();
  let selectedModel = modelSelect ? modelSelect.value : "";

  if (!userText && attachedImages.length === 0) return;

  // Auto-select first available model if not yet selected
  if (!selectedModel && modelSelect && modelSelect.options.length > 0) {
    for (let i = 0; i < modelSelect.options.length; i++) {
      if (modelSelect.options[i].value) {
        modelSelect.selectedIndex = i;
        selectedModel = modelSelect.options[i].value;
        if (activeModelName) activeModelName.textContent = selectedModel;
        break;
      }
    }
  }

  if (!selectedModel) {
    alert("Please select or pull an Ollama model from the top dropdown before sending.");
    return;
  }

  // Snapshot attached images and reset preview
  const currentImages = [...attachedImages];
  attachedImages = [];
  renderImagePreviews();

  // Add User Message to UI with attached image previews
  const previewUrls = currentImages.map((img) => img.dataUrl);
  appendMessage("user", userText, previewUrls);
  chatInput.value = "";
  autoResizeInput();

  // Create Assistant Message container with streaming cursor
  const assistantBubble = appendMessage("assistant", "");
  const textContainer = assistantBubble.querySelector(".bubble-text");
  const cursor = document.createElement("span");
  cursor.className = "cursor-blink";
  textContainer.appendChild(cursor);

  // Prepare conversation payload for Ollama
  const userMsgPayload = { role: "user", content: userText };
  if (currentImages.length > 0) {
    userMsgPayload.images = currentImages.map((img) => img.base64);
  }
  conversationHistory.push(userMsgPayload);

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
            textContainer.textContent = receivedText;
            textContainer.appendChild(cursor);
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
    textContainer.textContent = receivedText;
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

function appendMessage(role, text, images = []) {
  const msgDiv = document.createElement("div");
  msgDiv.className = `message ${role}`;

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = role === "user" ? "👤" : "✨";

  const bubble = document.createElement("div");
  bubble.className = "message-bubble";

  // Display image thumbnails if attached
  if (images && images.length > 0) {
    const strip = document.createElement("div");
    strip.className = "message-images-strip";
    images.forEach((imgSrc) => {
      const imgEl = document.createElement("img");
      imgEl.src = imgSrc;
      imgEl.className = "message-image-thumb";
      imgEl.title = "Click to enlarge screenshot";
      imgEl.addEventListener("click", () => openModal(imgSrc));
      strip.appendChild(imgEl);
    });
    bubble.appendChild(strip);
  }

  const textContainer = document.createElement("div");
  textContainer.className = "bubble-text";
  textContainer.textContent = text;
  bubble.appendChild(textContainer);

  msgDiv.appendChild(avatar);
  msgDiv.appendChild(bubble);
  messagesList.appendChild(msgDiv);
  messagesList.scrollTop = messagesList.scrollHeight;
  return bubble;
}

// ====================================================
// Interactive Calendar & Festivals System
// ====================================================

// Calendar State
let calCurrentDate = new Date(); // Year and month being viewed
let calSelectedDate = new Date(); // Specifically clicked date
let calActiveFilter = "all"; // 'all', 'festival', 'holiday', 'events'

// Calendar DOM Elements
const calPrevMonthBtn = document.getElementById("calPrevMonthBtn");
const calNextMonthBtn = document.getElementById("calNextMonthBtn");
const calTodayBtn = document.getElementById("calTodayBtn");
const calCurrentMonthYear = document.getElementById("calCurrentMonthYear");
const calendarGrid = document.getElementById("calendarGrid");
const monthFestivalsList = document.getElementById("monthFestivalsList");

const selDateDayNumber = document.getElementById("selDateDayNumber");
const selDateWeekday = document.getElementById("selDateWeekday");
const selDateFull = document.getElementById("selDateFull");
const selDateFestivalBox = document.getElementById("selDateFestivalBox");

const customEventInput = document.getElementById("customEventInput");
const addCustomEventBtn = document.getElementById("addCustomEventBtn");
const customEventsList = document.getElementById("customEventsList");

// AI Action Buttons
const aiAskFestivalBtn = document.getElementById("aiAskFestivalBtn");
const aiEssayBtn = document.getElementById("aiEssayBtn");
const aiWishesBtn = document.getElementById("aiWishesBtn");
const aiStudyPlanBtn = document.getElementById("aiStudyPlanBtn");

// Filter buttons
document.querySelectorAll(".cal-filter-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".cal-filter-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    calActiveFilter = btn.getAttribute("data-filter") || "all";
    renderCalendar();
  });
});

// Navigation buttons
if (calPrevMonthBtn) {
  calPrevMonthBtn.addEventListener("click", () => {
    calCurrentDate.setMonth(calCurrentDate.getMonth() - 1);
    renderCalendar();
  });
}

if (calNextMonthBtn) {
  calNextMonthBtn.addEventListener("click", () => {
    calCurrentDate.setMonth(calCurrentDate.getMonth() + 1);
    renderCalendar();
  });
}

if (calTodayBtn) {
  calTodayBtn.addEventListener("click", () => {
    calCurrentDate = new Date();
    calSelectedDate = new Date();
    renderCalendar();
    updateSelectedDateView();
  });
}

// Comprehensive Festivals & Observances Database (with 2026, 2025, 2027 lunar & fixed solar dates)
const FESTIVALS_DATABASE = [
  // Fixed National & Annual Days
  { date: "01-01", type: "holiday", emoji: "🎉", title: "New Year's Day", desc: "First day of the year in the modern Gregorian calendar." },
  { date: "01-14", type: "festival", emoji: "🪁", title: "Makar Sankranti / Pongal", desc: "Harvest festival marking the sun's transit into Capricorn (Makara), celebrated with kite flying and sesame sweets." },
  { date: "01-26", type: "holiday", emoji: "🇮🇳", title: "Republic Day", desc: "Gazetted National Holiday honoring the Constitution of India coming into effect in 1950." },
  { date: "02-28", type: "exam", emoji: "🔬", title: "National Science Day", desc: "Celebrates the discovery of the Raman Effect by Sir C.V. Raman; marked by school science exhibitions." },
  { date: "04-14", type: "holiday", emoji: "⚖️", title: "Dr. B.R. Ambedkar Jayanti", desc: "National holiday celebrating the birth of the chief architect of the Indian Constitution." },
  { date: "05-01", type: "holiday", emoji: "🚩", title: "Maharashtra Day / Labour Day", desc: "Formation of the state of Maharashtra in 1960 and International Workers' Day." },
  { date: "06-21", type: "festival", emoji: "🧘", title: "International Yoga Day", desc: "Global celebration promoting physical and mental well-being through Yoga." },
  { date: "08-15", type: "holiday", emoji: "🇮🇳", title: "Independence Day", desc: "Gazetted National Holiday celebrating India's independence in 1947 with flag hoistings and patriotic events." },
  { date: "09-05", type: "exam", emoji: "👨‍🏫", title: "Teachers' Day", desc: "Honoring Dr. Sarvepalli Radhakrishnan and celebrating teachers across schools in India." },
  { date: "10-02", type: "holiday", emoji: "🕊️", title: "Mahatma Gandhi Jayanti", desc: "Gazetted National Holiday commemorating the birth of the Father of the Nation, Mahatma Gandhi." },
  { date: "11-14", type: "exam", emoji: "🧒", title: "Children's Day (Bal Diwas)", desc: "Celebration of Pandit Jawaharlal Nehru's birthday with school programs and sports." },
  { date: "12-25", type: "festival", emoji: "🎄", title: "Christmas Day", desc: "Christian holiday celebrating the birth of Jesus Christ, marked with carols, feasts, and gifting." },

  // 2026 Lunar Festivals & Important Exam Windows
  { date: "2026-02-15", type: "festival", emoji: "🔱", title: "Maha Shivratri", desc: "Major Hindu festival honoring Lord Shiva, observed with fasting, prayers, and overnight vigil." },
  { date: "2026-03-03", type: "festival", emoji: "🎨", title: "Holi (Dhulivandan)", desc: "Festival of colors signifying the victory of good over evil and the arrival of vibrant spring." },
  { date: "2026-03-19", type: "festival", emoji: "🚩", title: "Gudi Padwa / Ugadi", desc: "Traditional Marathi and Telugu New Year celebrated with Gudi flags, neem-jaggery prasad, and purnapoli." },
  { date: "2026-03-20", type: "holiday", emoji: "🌙", title: "Eid-ul-Fitr (Ramzan Eid)", desc: "Islamic holiday marking the conclusion of the holy month of fasting (Ramadan), celebrated with feasts and charity." },
  { date: "2026-03-27", type: "festival", emoji: "🏹", title: "Ram Navami", desc: "Celebration of the birth of Lord Rama, the seventh avatar of Vishnu." },
  { date: "2026-04-03", type: "holiday", emoji: "✝️", title: "Good Friday", desc: "Christian day of solemn prayer commemorating the crucifixion and death of Jesus Christ." },
  { date: "2026-05-27", type: "holiday", emoji: "🌙", title: "Bakrid (Eid-ul-Adha)", desc: "Feast of the Sacrifice honoring the devotion of Ibrahim." },
  { date: "2026-06-26", type: "holiday", emoji: "🌙", title: "Muharram", desc: "First month of the Islamic calendar, a sacred month of remembrance." },
  { date: "2026-08-28", type: "festival", emoji: "🧵", title: "Raksha Bandhan", desc: "Celebrates the pure bond of love and protection between brothers and sisters." },
  { date: "2026-09-04", type: "festival", emoji: "🦚", title: "Krishna Janmashtami", desc: "Celebrates the birth of Lord Krishna with Dahi Handi and midnight aarti." },
  { date: "2026-09-14", type: "festival", emoji: "🐘", title: "Ganesh Chaturthi", desc: "Vibrant festival celebrating the arrival of Lord Ganesha, especially grand in Maharashtra." },
  { date: "2026-10-18", type: "festival", emoji: "🌸", title: "Durga Ashtami (Navratri)", desc: "Honoring Goddess Durga's triumph over Mahishasura; marked by Garba and Dandiya." },
  { date: "2026-10-20", type: "holiday", emoji: "🏹", title: "Dussehra (Vijayadashami)", desc: "Victory of good over evil, Lord Rama's victory over Ravana, and worshipping tools (Shastra Puja)." },
  { date: "2026-10-29", type: "festival", emoji: "🌙", title: "Karwa Chauth", desc: "Traditional fast observed by married women for the health and longevity of their husbands." },
  { date: "2026-11-07", type: "exam", emoji: "📝", title: "JNVST Class 6 Entrance Exam (Winter Bound)", desc: "Jawahar Navodaya Vidyalaya Selection Test Phase 1 examination date." },
  { date: "2026-11-08", type: "festival", emoji: "🪙", title: "Dhanteras", desc: "Auspicious day worshipping Goddess Lakshmi and Lord Dhanvantari, marked by buying metal or utensils." },
  { date: "2026-11-09", type: "festival", emoji: "🪔", title: "Naraka Chaturdashi / Choti Diwali", desc: "Lord Krishna's victory over demon Narakasura, celebrated with morning oil bath (Abhyanga Snan)." },
  { date: "2026-11-10", type: "holiday", emoji: "🪔", title: "Diwali (Lakshmi Pujan)", desc: "The grand festival of lights celebrating the homecoming of Lord Rama, celebrated with diyas, sweets, and fireworks." },
  { date: "2026-11-11", type: "festival", emoji: "🌾", title: "Govardhan Puja / Balipratipada", desc: "New Year in Gujarat, worshipping Govardhan hill and King Bali." },
  { date: "2026-11-12", type: "festival", emoji: "👫", title: "Bhai Dooj / Bhau Beej", desc: "Auspicious celebration of the loving bond between sisters and brothers with tilak and gifts." },
  { date: "2026-11-16", type: "festival", emoji: "☀️", title: "Chhath Puja", desc: "Ancient Vedic festival dedicated to Surya (Sun God) and Chhathi Maiya for prosperity and longevity." },
  { date: "2026-11-24", type: "holiday", emoji: "🪯", title: "Guru Nanak Jayanti (Gurpurab)", desc: "Birth anniversary of Guru Nanak Dev Ji, founder of Sikhism, marked with Nagar Kirtan and Langar." },

  // 2025 Highlights
  { date: "2025-03-14", type: "festival", emoji: "🎨", title: "Holi", desc: "Festival of colors." },
  { date: "2025-10-20", type: "holiday", emoji: "🪔", title: "Diwali", desc: "Festival of lights." },
  { date: "2025-10-02", type: "holiday", emoji: "Dussehra", title: "Vijayadashami", desc: "Victory of good over evil." }
];

// Helper: Custom Events in localStorage
function getCustomEvents() {
  try {
    const raw = localStorage.getItem("nexora_custom_events");
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveCustomEvents(events) {
  try {
    localStorage.setItem("nexora_custom_events", JSON.stringify(events));
  } catch (e) {
    console.error("Could not save custom events:", e);
  }
}

// Find festivals & events for a specific Date object
function getEventsForDate(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const fullKey = `${yyyy}-${mm}-${dd}`;
  const monthDayKey = `${mm}-${dd}`;

  // Find system festivals
  const matches = FESTIVALS_DATABASE.filter(
    (item) => item.date === fullKey || item.date === monthDayKey
  );

  // Find custom events
  const customEvents = getCustomEvents();
  const userItems = customEvents[fullKey] || [];

  return {
    festivals: matches,
    custom: userItems,
    fullKey: fullKey
  };
}

// Render Monthly Calendar
function renderCalendar() {
  if (!calendarGrid) return;

  const year = calCurrentDate.getFullYear();
  const month = calCurrentDate.getMonth();

  // Set Title
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  if (calCurrentMonthYear) {
    calCurrentMonthYear.textContent = `${monthNames[month]} ${year}`;
  }

  calendarGrid.innerHTML = "";

  // Days calculation
  const firstDayIndex = new Date(year, month, 1).getDay(); // 0 (Sun) - 6 (Sat)
  const totalDays = new Date(year, month + 1, 0).getDate();
  const prevMonthTotalDays = new Date(year, month, 0).getDate();

  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;

  // 1. Prev Month Leading Days
  for (let i = firstDayIndex - 1; i >= 0; i--) {
    const dayNum = prevMonthTotalDays - i;
    const cellDate = new Date(year, month - 1, dayNum);
    const cell = createDayCell(cellDate, dayNum, true);
    calendarGrid.appendChild(cell);
  }

  // 2. Current Month Days
  for (let dayNum = 1; dayNum <= totalDays; dayNum++) {
    const cellDate = new Date(year, month, dayNum);
    const isToday = isCurrentMonth && today.getDate() === dayNum;
    const isSelected =
      calSelectedDate.getFullYear() === year &&
      calSelectedDate.getMonth() === month &&
      calSelectedDate.getDate() === dayNum;

    const cell = createDayCell(cellDate, dayNum, false, isToday, isSelected);
    calendarGrid.appendChild(cell);
  }

  // 3. Next Month Trailing Days (fill 35 or 42 grid slots)
  const filledCount = firstDayIndex + totalDays;
  const nextDays = filledCount > 35 ? 42 - filledCount : 35 - filledCount;
  for (let dayNum = 1; dayNum <= nextDays; dayNum++) {
    const cellDate = new Date(year, month + 1, dayNum);
    const cell = createDayCell(cellDate, dayNum, true);
    calendarGrid.appendChild(cell);
  }

  updateSelectedDateView();
  renderMonthFestivalsList(year, month);
}

function createDayCell(d, dayNum, isOtherMonth, isToday = false, isSelected = false) {
  const cell = document.createElement("div");
  cell.className = "cal-day-cell";
  if (isOtherMonth) cell.classList.add("other-month");
  if (isToday) cell.classList.add("today");
  if (isSelected) cell.classList.add("selected");

  const topRow = document.createElement("div");
  topRow.className = "cal-day-top";

  const numSpan = document.createElement("span");
  numSpan.className = "cal-day-num";
  numSpan.textContent = dayNum;
  topRow.appendChild(numSpan);
  cell.appendChild(topRow);

  const { festivals, custom } = getEventsForDate(d);

  // Apply Filter
  let showFestivals = true;
  let showHolidays = true;
  let showCustom = true;

  if (calActiveFilter === "festival") {
    showHolidays = false;
    showCustom = false;
  } else if (calActiveFilter === "holiday") {
    showFestivals = false;
    showCustom = false;
  } else if (calActiveFilter === "events") {
    showFestivals = false;
    showHolidays = false;
  }

  // Badges container
  if (showFestivals || showHolidays) {
    festivals.forEach((f) => {
      if (calActiveFilter === "festival" && f.type !== "festival") return;
      if (calActiveFilter === "holiday" && f.type !== "holiday") return;

      const badge = document.createElement("div");
      badge.className = `cal-day-badge ${f.type || "festival"}`;
      badge.textContent = `${f.emoji || ""} ${f.title}`;
      badge.title = `${f.title}: ${f.desc}`;
      cell.appendChild(badge);
    });
  }

  if (showCustom && custom.length > 0) {
    custom.forEach((evt) => {
      const badge = document.createElement("div");
      badge.className = "cal-day-badge custom";
      badge.textContent = `📌 ${evt}`;
      badge.title = evt;
      cell.appendChild(badge);
    });
  }

  // Click handler
  cell.addEventListener("click", () => {
    calSelectedDate = new Date(d);
    document.querySelectorAll(".cal-day-cell").forEach((c) => c.classList.remove("selected"));
    cell.classList.add("selected");
    updateSelectedDateView();
  });

  return cell;
}

// Update the Selected Date Card Details
function updateSelectedDateView() {
  if (!selDateDayNumber || !selDateWeekday || !selDateFull) return;

  const d = calSelectedDate;
  const dayNum = d.getDate();
  const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  selDateDayNumber.textContent = dayNum;
  selDateWeekday.textContent = weekdays[d.getDay()];
  selDateFull.textContent = `${months[d.getMonth()]} ${dayNum}, ${d.getFullYear()}`;

  const { festivals, custom, fullKey } = getEventsForDate(d);

  // Render Festival Details Box
  if (selDateFestivalBox) {
    selDateFestivalBox.innerHTML = "";
    if (festivals.length > 0) {
      festivals.forEach((f) => {
        const card = document.createElement("div");
        card.className = "festival-tag-card";
        card.innerHTML = `
          <div class="festival-tag-title">
            <span>${f.emoji || "🌟"}</span>
            <span>${f.title}</span>
            <span style="font-size: 0.7rem; font-weight: normal; color: var(--text-muted); margin-left: auto;">${f.type.toUpperCase()}</span>
          </div>
          <div class="festival-tag-desc">${f.desc}</div>
        `;
        selDateFestivalBox.appendChild(card);
      });
    } else {
      selDateFestivalBox.innerHTML = `
        <div style="font-size: 0.8rem; color: var(--text-muted); padding: 8px 0;">
          No national holidays on this date. A regular school & work day!
        </div>
      `;
    }
  }

  // Render Custom Events for this Date
  renderCustomEventsList(fullKey, custom);
}

function renderCustomEventsList(fullKey, customItems) {
  if (!customEventsList) return;
  customEventsList.innerHTML = "";

  if (customItems.length === 0) {
    customEventsList.innerHTML = `<div style="font-size: 0.74rem; color: var(--text-muted);">No custom notes for this date.</div>`;
    return;
  }

  customItems.forEach((item, idx) => {
    const el = document.createElement("div");
    el.className = "custom-event-item";
    el.innerHTML = `
      <span>📌 ${item}</span>
      <span class="custom-event-del" title="Delete note">&times;</span>
    `;

    el.querySelector(".custom-event-del").addEventListener("click", () => {
      const allEvents = getCustomEvents();
      if (allEvents[fullKey]) {
        allEvents[fullKey].splice(idx, 1);
        if (allEvents[fullKey].length === 0) delete allEvents[fullKey];
        saveCustomEvents(allEvents);
        renderCalendar();
      }
    });

    customEventsList.appendChild(el);
  });
}

// Add Custom Event
if (addCustomEventBtn && customEventInput) {
  const addEvent = () => {
    const text = customEventInput.value.trim();
    if (!text) return;

    const yyyy = calSelectedDate.getFullYear();
    const mm = String(calSelectedDate.getMonth() + 1).padStart(2, "0");
    const dd = String(calSelectedDate.getDate()).padStart(2, "0");
    const key = `${yyyy}-${mm}-${dd}`;

    const allEvents = getCustomEvents();
    if (!allEvents[key]) allEvents[key] = [];
    allEvents[key].push(text);
    saveCustomEvents(allEvents);

    customEventInput.value = "";
    renderCalendar();
  };

  addCustomEventBtn.addEventListener("click", addEvent);
  customEventInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addEvent();
  });
}

// Render Month's Upcoming Festivals List
function renderMonthFestivalsList(year, month) {
  if (!monthFestivalsList) return;
  monthFestivalsList.innerHTML = "";

  const mm = String(month + 1).padStart(2, "0");
  const monthItems = [];

  const totalDays = new Date(year, month + 1, 0).getDate();
  for (let d = 1; d <= totalDays; d++) {
    const dateObj = new Date(year, month, d);
    const { festivals } = getEventsForDate(dateObj);
    festivals.forEach((f) => {
      monthItems.push({ ...f, dayNumber: d, dateObj: dateObj });
    });
  }

  if (monthItems.length === 0) {
    monthFestivalsList.innerHTML = `<div style="font-size: 0.76rem; color: var(--text-muted); padding: 4px 0;">No major festivals in this month.</div>`;
    return;
  }

  const today = new Date();

  monthItems.forEach((f) => {
    const item = document.createElement("div");
    item.className = "month-festival-item";

    let timeBadge = "";
    if (
      today.getFullYear() === year &&
      today.getMonth() === month &&
      today.getDate() === f.dayNumber
    ) {
      timeBadge = `<b style="color: #34d399;">Today!</b>`;
    } else {
      timeBadge = `<span>Day ${f.dayNumber}</span>`;
    }

    item.innerHTML = `
      <span>${f.emoji || "🌟"} <b>${f.title}</b></span>
      <span style="font-size: 0.72rem; color: var(--text-muted);">${timeBadge}</span>
    `;

    item.addEventListener("click", () => {
      calSelectedDate = new Date(f.dateObj);
      renderCalendar();
    });

    monthFestivalsList.appendChild(item);
  });
}

// ----------------------------------------------------
// AI One-Click Action Handlers
// ----------------------------------------------------
function executeAIPrompt(promptText) {
  switchTab("playground");
  chatInput.value = promptText;
  autoResizeInput();
  handleSend();
}

if (aiAskFestivalBtn) {
  aiAskFestivalBtn.addEventListener("click", () => {
    const d = calSelectedDate;
    const { festivals } = getEventsForDate(d);
    const festivalName = festivals.length > 0 ? festivals[0].title : `the date ${d.toLocaleDateString()}`;
    const prompt = `Tell me the significance, cultural history, traditions, and story behind ${festivalName}. Provide 3 interesting historical facts and explain how it is celebrated in India.`;
    executeAIPrompt(prompt);
  });
}

if (aiEssayBtn) {
  aiEssayBtn.addEventListener("click", () => {
    const d = calSelectedDate;
    const { festivals } = getEventsForDate(d);
    const festivalName = festivals.length > 0 ? festivals[0].title : `भारतीय सण आणि संस्कृती`;
    const prompt = `नवोदय विद्यालय निवड परीक्षा (JNVST Class 5/6) साठी '${festivalName}' या विषयावर एक सुंदर मराठी उतारा (Comprehension Passage) तयार करा आणि त्यावर आधारित ५ बहुपर्यायी प्रश्न (A, B, C, D पर्यायांसह - समानार्थी शब्द आणि बोधासह) व योग्य उत्तरांची यादी द्या.`;
    executeAIPrompt(prompt);
  });
}

if (aiWishesBtn) {
  aiWishesBtn.addEventListener("click", () => {
    const d = calSelectedDate;
    const { festivals } = getEventsForDate(d);
    const festivalName = festivals.length > 0 ? festivals[0].title : `Festival Celebration`;
    const prompt = `Write 5 heartfelt, inspirational greeting messages and wishes for '${festivalName}' in Marathi, Hindi, and English. Keep them poetic and uplifting.`;
    executeAIPrompt(prompt);
  });
}

if (aiStudyPlanBtn) {
  aiStudyPlanBtn.addEventListener("click", () => {
    const d = calSelectedDate;
    const dateStr = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    const prompt = `Create a structured day-by-day study schedule and revision timetable for a student preparing for the Navodaya (JNVST) entrance examination targeting the milestone date: ${dateStr}. Cover Mental Ability (बुद्धिमत्ता), Arithmetic (अंकगणित), and Language (भाषा).`;
    executeAIPrompt(prompt);
  });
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
renderCalendar();

