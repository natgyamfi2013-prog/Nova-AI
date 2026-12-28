const form = document.getElementById("chat-form");
const input = document.getElementById("message-input");
const sendButton = document.getElementById("send-button");
const charCount = document.getElementById("char-count");
const welcomeView = document.getElementById("welcome-view");
const conversationView = document.getElementById("conversation-view");
const recentList = document.getElementById("recent-list");
const connectionLabel = document.getElementById("connection-label");
const statusPill = document.querySelector(".status-pill");
const sidebar = document.getElementById("sidebar");
const toast = document.getElementById("toast");
const aboutModal = document.getElementById("about-modal");

// Frontend (Netlify) connects to the Gemini backend (Render).
const API_BASE_URL = "https://nova-ai-kw0t.onrender.com";

let activeConversation = null;
let conversations = [];
let isWaiting = false;
let toastTimer;

function makeConversation() {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: "New conversation",
    messages: [],
  };
}

function escapeTitle(text) {
  const cleaned = text.trim().replace(/\s+/g, " ");
  return cleaned.length > 36
    ? `${cleaned.slice(0, 36)}…`
    : cleaned || "New conversation";
}

function renderRecent() {
  recentList.replaceChildren();
  const populated = conversations.filter(
    (conversation) => conversation.messages.length
  );
  if (!populated.length) {
    const empty = document.createElement("p");
    empty.className = "empty-recent";
    empty.textContent = "Your conversations will appear here.";
    recentList.append(empty);
    return;
  }

  populated
    .slice()
    .reverse()
    .slice(0, 8)
    .forEach((conversation) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "recent-item";
      button.textContent = conversation.title;
      button.title = conversation.title;
      button.addEventListener("click", () => openConversation(conversation.id));
      recentList.append(button);
    });
}

function formatMessage(text, parent) {
  const boldPattern = /\*\*(.+?)\*\*/gs;
  let cursor = 0;
  let match;
  while ((match = boldPattern.exec(text)) !== null) {
    parent.append(document.createTextNode(text.slice(cursor, match.index)));
    const strong = document.createElement("strong");
    strong.textContent = match[1];
    parent.append(strong);
    cursor = match.index + match[0].length;
  }
  parent.append(document.createTextNode(text.slice(cursor)));
}

function renderConversation() {
  conversationView.replaceChildren();
  const messages = activeConversation?.messages || [];
  messages.forEach((message) => {
    const row = document.createElement("article");
    row.className = `message ${ message.role === "user" ? "user-message" : "assistant-message" }`;
    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = message.role === "user" ? "N" : "✳";
    const body = document.createElement("div");
    body.className = "message-body";
    const author = document.createElement("div");
    author.className = "message-author";
    author.textContent = message.role === "user" ? "You" : "Nova";
    const text = document.createElement("div");
    text.className = "message-text";
    formatMessage(message.content, text);
    body.append(author, text);
    row.append(avatar, body);
    conversationView.append(row);
  });
  conversationView.scrollTop = conversationView.scrollHeight;
}

function showConversation() {
  welcomeView.classList.add("hidden");
  conversationView.classList.remove("hidden");
  renderConversation();
}

function openConversation(id) {
  const match = conversations.find((conversation) => conversation.id === id);
  if (!match) return;
  activeConversation = match;
  showConversation();
  sidebar.classList.remove("open");
  input.focus();
}

function startNewChat() {
  activeConversation = makeConversation();
  conversations.push(activeConversation);
  welcomeView.classList.remove("hidden");
  conversationView.classList.add("hidden");
  conversationView.replaceChildren();
  input.value = "";
  resizeInput();
  updateCounter();
  sidebar.classList.remove("open");
  input.focus();
}

function resizeInput() {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 150)}px`;
}

function updateCounter() {
  charCount.textContent = input.value.length
    ? `${input.value.length}/4000`
    : "";
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3500);
}

function addTypingIndicator() {
  const row = document.createElement("article");
  row.className = "message assistant-message";
  row.id = "typing-message";
  const avatar = document.createElement("span");
  avatar.className = "message-avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = "✳";
  const body = document.createElement("div");
  body.className = "message-body";
  const author = document.createElement("div");
  author.className = "message-author";
  author.textContent = "Nova";
  const dots = document.createElement("div");
  dots.className = "typing-indicator";
  dots.setAttribute("aria-label", "Nova is thinking");
  for (let i = 0; i < 3; i += 1) dots.append(document.createElement("span"));
  body.append(author, dots);
  row.append(avatar, body);
  conversationView.append(row);
  conversationView.scrollTop = conversationView.scrollHeight;
}

async function sendMessage(rawMessage) {
  const message = rawMessage.trim();
  if (!message || isWaiting) return;
  if (!activeConversation || activeConversation.messages.length === 0) {
    if (!activeConversation) {
      activeConversation = makeConversation();
      conversations.push(activeConversation);
    }
    activeConversation.title = escapeTitle(message);
  }

  activeConversation.messages.push({ role: "user", content: message });
  renderRecent();
  showConversation();
  input.value = "";
  resizeInput();
  updateCounter();
  isWaiting = true;
  sendButton.disabled = true;
  addTypingIndicator();

  try {
    const response = await fetch(`${API_BASE_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: activeConversation.messages }),
    });
    const rawResponse = await response.text();
    let data;
    try {
      data = rawResponse ? JSON.parse(rawResponse) : {};
    } catch {
      throw new Error(
        "The Nova server returned an unexpected response. Check the Render deployment."
      );
    }
    if (!response.ok)
      throw new Error(data.error || `Nova server error (${response.status}).`);
    if (typeof data.reply !== "string" || !data.reply.trim()) {
      throw new Error(
        "The server did not return a reply. Check the backend response format."
      );
    }

    document.getElementById("typing-message")?.remove();
    activeConversation.messages.push({
      role: "assistant",
      content: data.reply,
    });
    connectionLabel.textContent = "Gemini connected";
    statusPill.classList.add("live");
    renderConversation();
  } catch (error) {
    document.getElementById("typing-message")?.remove();
    showToast(
      error.message ||
        "Could not connect to Nova. Check your connection and try again."
    );
    renderConversation();
  } finally {
    isWaiting = false;
    sendButton.disabled = false;
    input.focus();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage(input.value);
});

input.addEventListener("input", () => {
  resizeInput();
  updateCounter();
});

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

document.querySelectorAll(".suggestion-card").forEach((button) => {
  button.addEventListener("click", () =>
    sendMessage(button.dataset.prompt || "")
  );
});

document.getElementById("new-chat").addEventListener("click", startNewChat);

connectionLabel.textContent = "Ready to connect";
document.getElementById("explore-link").addEventListener("click", () => {
  document
    .querySelector(".suggestion-grid")
    .scrollIntoView({ behavior: "smooth", block: "center" });
  showToast("Pick a prompt to explore a new idea with Nova.");
});

document
  .getElementById("mobile-menu")
  .addEventListener("click", () => sidebar.classList.toggle("open"));
document
  .getElementById("help-button")
  .addEventListener("click", () => aboutModal.classList.remove("hidden"));
document
  .getElementById("modal-close")
  .addEventListener("click", () => aboutModal.classList.add("hidden"));
aboutModal.addEventListener("click", (event) => {
  if (event.target === aboutModal) aboutModal.classList.add("hidden");
});
document.getElementById("modal-setup").addEventListener("click", (event) => {
  event.preventDefault();
  aboutModal.classList.add("hidden");
  showToast(
    "Nova uses the Gemini API key stored securely on your Render server."
  );
});
document.querySelector(".plan-card a").addEventListener("click", (event) => {
  event.preventDefault();
  showToast(
    "Nova uses the Gemini API key stored securely on your Render server."
  );
});

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    startNewChat();
  }
  if (event.key === "Escape") {
    aboutModal.classList.add("hidden");
    sidebar.classList.remove("open");
  }
});