const STORAGE_KEY = "blue-star-ac-chat-history";
const form = document.querySelector("#chat-form");
const input = document.querySelector("#message");
const conversation = document.querySelector("#conversation");
const welcome = document.querySelector("#welcome");
const statusMessage = document.querySelector("#status");
const sendButton = document.querySelector("#send-button");
const sendIcon = document.querySelector("#send-icon");
const clearButton = document.querySelector("#clear-chat");
const chatScroll = document.querySelector("#chat-scroll");

let history = loadHistory();

function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter(
      (entry) =>
        entry &&
        typeof entry.question === "string" &&
        typeof entry.answer === "string" &&
        Array.isArray(entry.sources),
    );
  } catch {
    return [];
  }
}

function persistHistory() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function addMessage(role, text, sources = []) {
  const row = makeElement("article", `message-row ${role}`);
  row.setAttribute("aria-label", role === "user" ? "Your message" : "Assistant response");

  if (role === "assistant") {
    const avatar = makeElement("div", "message-avatar");
    avatar.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" class="h-4 w-4" aria-hidden="true"><path d="M12 3v3m0 12v3M4.2 5.2l2.1 2.1m11.4 11.4 2.1 2.1M3 12h3m12 0h3M4.2 18.8l2.1-2.1M17.7 6.3l2.1-2.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="12" r="3.5" stroke="currentColor" stroke-width="1.7"/></svg>';
    row.append(avatar);
  }

  const content = document.createElement("div");
  content.className = "min-w-0";
  content.append(makeElement("div", "message-bubble", text));

  if (role === "assistant" && sources.length > 0) {
    content.append(makeElement("p", "source-label", `From the manual · ${sources.join(", ")}`));
  }

  row.append(content);
  conversation.append(row);
  chatScroll.scrollTop = chatScroll.scrollHeight;
  return row;
}

function renderHistory() {
  for (const entry of history) {
    addMessage("user", entry.question);
    addMessage("assistant", entry.answer, entry.sources);
  }
  if (history.length > 0) welcome.hidden = true;
}

function showTyping() {
  const row = makeElement("article", "message-row assistant");
  row.setAttribute("aria-label", "Assistant is thinking");
  const avatar = makeElement("div", "message-avatar");
  avatar.textContent = "✦";
  const bubble = makeElement("div", "message-bubble flex items-center gap-1.5");
  for (let index = 0; index < 3; index += 1) {
    bubble.append(makeElement("span", "typing-dot"));
  }
  row.append(avatar, bubble);
  conversation.append(row);
  chatScroll.scrollTop = chatScroll.scrollHeight;
  return row;
}

function setLoading(loading) {
  sendButton.disabled = loading;
  input.disabled = loading;
  sendIcon.innerHTML = loading
    ? '<path d="M12 3a9 9 0 1 0 9 9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
    : '<path d="m5 12 14-7-4.5 14-2.7-5.3L5 12Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="m11.8 13.7 3.1-3.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>';
  sendIcon.classList.toggle("animate-spin", loading);
}

async function sendMessage(message) {
  const question = message.trim();
  if (!question || sendButton.disabled) return;

  welcome.hidden = true;
  addMessage("user", question);
  input.value = "";
  input.style.height = "auto";
  statusMessage.textContent = "Looking through your manual...";
  setLoading(true);
  const typing = showTyping();

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: question,
        history: history.map(({ question: oldQuestion, answer }) => ({
          question: oldQuestion,
          answer,
        })),
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        result.error || `The server could not process the request (HTTP ${response.status}).`,
      );
    }

    history.push({
      question,
      answer: result.answer,
      sources: Array.isArray(result.sources) ? result.sources : [],
    });
    persistHistory();
    typing.remove();
    addMessage("assistant", result.answer, result.sources || []);
    statusMessage.textContent = "";
  } catch (error) {
    typing.remove();
    addMessage(
      "assistant",
      error instanceof Error
        ? `I couldn't get an answer right now. ${error.message}`
        : "I couldn't get an answer right now. Please try again.",
    );
    statusMessage.textContent = "Check that Flask and Ollama are running, then try again.";
  } finally {
    setLoading(false);
    input.focus();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage(input.value);
});

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 144)}px`;
});

document.querySelectorAll("[data-prompt]").forEach((button) => {
  button.addEventListener("click", () => {
    const prompt = button.getAttribute("data-prompt");
    if (prompt) sendMessage(prompt);
  });
});

clearButton.addEventListener("click", () => {
  history = [];
  localStorage.removeItem(STORAGE_KEY);
  conversation.querySelectorAll(".message-row").forEach((message) => message.remove());
  welcome.hidden = false;
  statusMessage.textContent = "Conversation cleared.";
  input.focus();
});

renderHistory();
