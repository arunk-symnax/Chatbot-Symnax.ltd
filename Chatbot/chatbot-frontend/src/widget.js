// Standalone Shadow DOM Chatbot Widget for Symnax Analytics
// Embeddable via <script src="https://chat.your-domain/widget.js" data-api-url="https://chat-api.your-domain" defer></script>

(function initSymnaxWidget() {
  if (window.__SYMNAX_WIDGET_LOADED__) return;
  window.__SYMNAX_WIDGET_LOADED__ = true;

  const currentScript = document.currentScript;
  const API_URL = (
    currentScript?.getAttribute('data-api-url') ||
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_CHATBOT_API_URL) ||
    'http://localhost:4000'
  ).replace(/\/$/, '');

  const STORAGE_KEY_THEME = 'symnax_chatbot_theme';
  try {
    sessionStorage.removeItem('symnax_chatbot_session_id');
    sessionStorage.removeItem('symnax_chatbot_history');
  } catch {}

  const host = document.createElement('div');
  host.id = 'symnax-support-widget-host';
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    :host {
      all: initial;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    }
    * { box-sizing: border-box; }
    .launcher {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 2147483000;
      width: 60px;
      height: 60px;
      border-radius: 50%;
      border: none;
      cursor: pointer;
      background: linear-gradient(135deg, #181818 0%, #404040 100%);
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.28);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      transition: transform 0.2s ease, box-shadow 0.2s ease;
    }
    .launcher:hover {
      transform: translateY(-2px) scale(1.04);
      box-shadow: 0 16px 34px rgba(0, 0, 0, 0.38);
    }
    .popup {
      position: fixed;
      bottom: 96px;
      right: 24px;
      z-index: 2147483001;
      width: 380px;
      max-width: calc(100vw - 24px);
      height: 580px;
      max-height: calc(100vh - 120px);
      background: #ffffff;
      border-radius: 22px;
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.22);
      border: 1px solid #e2e8f0;
      display: none;
      flex-direction: column;
      overflow: hidden;
    }
    .popup.open { display: flex; }

    /* Header matching Chatbot Screenshot */
    .header {
      padding: 14px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid #f1f5f9;
      background: #ffffff;
    }
    .header-left {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .orb {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: conic-gradient(from 140deg, #181818, #737373, #d4d4d4, #404040, #181818);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18);
      flex-shrink: 0;
    }
    .title {
      font-size: 14px;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.2;
    }
    .subtitle {
      font-size: 11px;
      color: #64748b;
    }
    .header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .icon-btn {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: #64748b;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: background 0.15s, color 0.15s;
    }
    .icon-btn:hover {
      background: #f1f5f9;
      color: #0f172a;
    }

    /* Messages */
    .messages {
      flex: 1;
      overflow-y: auto;
      scrollbar-width: none;
      scrollbar-color: transparent transparent;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      background: #ffffff;
    }
    .messages::-webkit-scrollbar {
      width: 0;
      height: 0;
    }
    .messages.is-scrolling {
      scrollbar-width: thin;
      scrollbar-color: #94a3b8 transparent;
    }
    .messages.is-scrolling::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }
    .messages.is-scrolling::-webkit-scrollbar-track {
      background: transparent;
    }
    .messages.is-scrolling::-webkit-scrollbar-thumb {
      border-radius: 9999px;
      background: #94a3b8;
    }
    .msg {
      max-width: 88%;
      padding: 11px 14px;
      border-radius: 14px;
      font-size: 13.5px;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .msg.bot {
      align-self: flex-start;
      background: #ffffff;
      color: #1e293b;
      border: 1px solid #e2e8f0;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
    }
    .msg.user {
      align-self: flex-end;
      background: #f1f5f9;
      color: #0f172a;
    }
    .typing {
      align-self: flex-start;
      padding: 10px 14px;
      border-radius: 14px;
      border: 1px solid #e2e8f0;
      display: inline-flex;
      gap: 4px;
    }
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #94a3b8;
      animation: bounce 1.1s infinite ease-in-out;
    }
    .dot:nth-child(2) { animation-delay: 0.15s; }
    .dot:nth-child(3) { animation-delay: 0.3s; }
    @keyframes bounce {
      0%, 80%, 100% { transform: scale(0.7); opacity: 0.5; }
      40% { transform: scale(1); opacity: 1; }
    }

    /* Quick-reply pills */
    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      padding: 0 16px 10px;
    }
    .pill {
      padding: 7px 12px;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .pill:hover {
      border-color: #737373;
      background: #f5f5f5;
      color: #181818;
    }
    .pill.primary {
      background: #0f172a;
      color: #ffffff;
      border-color: #0f172a;
    }
    .pill.primary:hover {
      background: #404040;
      border-color: #404040;
      color: #ffffff;
    }
    .pill.selected {
      background: #2563eb;
      border-color: #2563eb;
      color: #ffffff;
    }
    .pill.selected:hover {
      background: #1d4ed8;
      border-color: #1d4ed8;
      color: #ffffff;
    }

    /* Input Bar matching Chatbot Screenshot */
    .input-wrap {
      padding: 12px 14px;
      border-top: 1px solid #f1f5f9;
      background: #ffffff;
    }
    .input-box {
      display: flex;
      align-items: center;
      gap: 8px;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 8px 12px;
      background: #ffffff;
    }
    .input-box:focus-within {
      border-color: #737373;
      box-shadow: 0 0 0 3px rgba(64, 64, 64, 0.12);
    }
    .input-box input {
      flex: 1;
      border: none;
      outline: none;
      font-size: 13.5px;
      color: #0f172a;
      background: transparent;
    }
    .send-btn {
      border: none;
      background: #0f172a;
      color: #ffffff;
      border-radius: 9px;
      padding: 6px 11px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .send-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    .popup[data-theme="dark"] {
      background: #181818;
      border-color: #383838;
      color: #f5f5f5;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    }
    .popup[data-theme="dark"] .header,
    .popup[data-theme="dark"] .messages,
    .popup[data-theme="dark"] .input-wrap {
      background: #181818;
      border-color: #303030;
    }
    .popup[data-theme="dark"] .title { color: #f5f5f5; }
    .popup[data-theme="dark"] .subtitle,
    .popup[data-theme="dark"] .icon-btn { color: #a3a3a3; }
    .popup[data-theme="dark"] .icon-btn:hover { background: #292929; color: #fff; }
    .popup[data-theme="dark"] .msg.bot,
    .popup[data-theme="dark"] .typing {
      background: #222;
      border-color: #383838;
      color: #f5f5f5;
      box-shadow: none;
    }
    .popup[data-theme="dark"] .msg.user { background: #303030; color: #f5f5f5; }
    .popup[data-theme="dark"] .pill {
      background: #222;
      border-color: #484848;
      color: #f5f5f5;
    }
    .popup[data-theme="dark"] .pill:hover {
      background: #333;
      border-color: #737373;
      color: #fff;
    }
    .popup[data-theme="dark"] .pill.primary {
      background: #f5f5f5;
      border-color: #f5f5f5;
      color: #181818;
    }
    .popup[data-theme="dark"] .pill.primary:hover { background: #d4d4d4; }
    .popup[data-theme="dark"] .pill.selected {
      background: #1d4ed8;
      border-color: #3b82f6;
      color: #ffffff;
    }
    .popup[data-theme="dark"] .pill.selected:hover {
      background: #2563eb;
      border-color: #60a5fa;
    }
    .popup[data-theme="dark"] .input-box {
      background: #222;
      border-color: #404040;
    }
    .popup[data-theme="dark"] .input-box:focus-within {
      border-color: #a3a3a3;
      box-shadow: 0 0 0 3px rgba(163, 163, 163, 0.12);
    }
    .popup[data-theme="dark"] .input-box input { color: #f5f5f5; }
    .popup[data-theme="dark"] .send-btn {
      background: #f5f5f5;
      color: #181818;
    }
    .popup[data-theme="dark"] .send-btn:hover { background: #d4d4d4; }
  `;

  shadow.appendChild(style);

  const container = document.createElement('div');
  container.innerHTML = `
    <button class="launcher" aria-label="Open Symnax Laptop Support">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
      </svg>
    </button>

    <div class="popup" role="dialog" aria-label="Symnax Laptop Support Assistant">
      <div class="header">
        <div class="header-left">
          <div class="orb"></div>
          <div>
            <div class="title">Symnax Support</div>
            <div class="subtitle">Laptop Ticketing Assistant</div>
          </div>
        </div>
        <div class="header-actions">
          <button class="icon-btn" id="themeBtn" title="Switch theme" aria-label="Switch theme">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path>
            </svg>
          </button>
          <button class="icon-btn" id="menuBtn" title="Main menu" aria-label="Main menu">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="5" cy="5" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="19" cy="5" r="2"/>
              <circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>
              <circle cx="5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="19" cy="19" r="2"/>
            </svg>
          </button>
          <button class="icon-btn" id="closeBtn" title="Close" aria-label="Close chat">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
      </div>

      <div class="messages" id="messages"></div>
      <div class="buttons" id="buttons"></div>

      <form class="input-wrap" id="chatForm">
        <div class="input-box">
          <input id="chatInput" type="text" placeholder="Type here..." autocomplete="off" />
          <button class="send-btn" id="sendBtn" type="submit">Send</button>
        </div>
      </form>
    </div>
  `;
  shadow.appendChild(container);

  const launcher = shadow.querySelector('.launcher');
  const popup = shadow.querySelector('.popup');
  const closeBtn = shadow.getElementById('closeBtn');
  const menuBtn = shadow.getElementById('menuBtn');
  const themeBtn = shadow.getElementById('themeBtn');
  const messagesEl = shadow.getElementById('messages');
  const buttonsEl = shadow.getElementById('buttons');
  const chatForm = shadow.getElementById('chatForm');
  const chatInput = shadow.getElementById('chatInput');
  let messagesScrollbarTimer = null;

  function showMessagesScrollbar() {
    messagesEl.classList.add('is-scrolling');
    clearTimeout(messagesScrollbarTimer);
    messagesScrollbarTimer = setTimeout(() => {
      messagesEl.classList.remove('is-scrolling');
    }, 800);
  }

  messagesEl.addEventListener('wheel', showMessagesScrollbar, { passive: true });
  messagesEl.addEventListener('touchmove', showMessagesScrollbar, { passive: true });

  function getInitialTheme() {
    try {
      const savedTheme = localStorage.getItem(STORAGE_KEY_THEME);
      if (savedTheme === 'dark' || savedTheme === 'light') return savedTheme;
    } catch {}
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme(theme, persist = false) {
    const nextTheme = theme === 'dark' ? 'dark' : 'light';
    popup.dataset.theme = nextTheme;
    const nextLabel = nextTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    themeBtn.setAttribute('aria-label', nextLabel);
    themeBtn.setAttribute('aria-pressed', String(nextTheme === 'dark'));
    themeBtn.title = nextLabel;
    themeBtn.innerHTML =
      nextTheme === 'dark'
        ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"></path></svg>'
        : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path></svg>';
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY_THEME, nextTheme);
      } catch {}
      window.dispatchEvent(new CustomEvent('symnax-chatbot-theme-change', { detail: { theme: nextTheme } }));
    }
  }

  applyTheme(getInitialTheme());
  window.addEventListener('symnax-chatbot-theme-change', (event) => {
    if (event.detail?.theme) applyTheme(event.detail.theme);
  });
  themeBtn.addEventListener('click', () => {
    applyTheme(popup.dataset.theme === 'dark' ? 'light' : 'dark', true);
  });

  let sessionId = null;
  let history = [];
  let currentButtons = [];
  let warnTimer = null;
  let expireTimer = null;
  let warnMin = 5;
  let expireMin = 15;

  function resetInactivityTimers() {
    clearTimeout(warnTimer);
    clearTimeout(expireTimer);
    warnTimer = setTimeout(() => {
      appendMessage('bot', `Are you still there? I'll keep your answers for ${expireMin - warnMin} more minutes.`);
    }, warnMin * 60 * 1000);

    expireTimer = setTimeout(() => {
      appendMessage('bot', 'This chat has ended because of inactivity. Nothing unsubmitted was saved.');
      currentButtons = [{ id: 'action_main_menu', label: 'Start again' }];
      renderButtons();
    }, expireMin * 60 * 1000);
  }

  function appendMessage(role, text) {
    history.push({ role, text });
    renderMessages();
  }

  function renderMessages(showTyping = false) {
    messagesEl.innerHTML = '';
    for (const m of history) {
      const div = document.createElement('div');
      div.className = `msg ${m.role}`;
      div.textContent = m.text;
      messagesEl.appendChild(div);
    }
    if (showTyping) {
      const typing = document.createElement('div');
      typing.className = 'typing';
      typing.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span>';
      messagesEl.appendChild(typing);
    }
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function renderButtons() {
    buttonsEl.innerHTML = '';
    for (const btn of currentButtons) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `pill ${btn.id === 'submit_confirm' ? 'primary' : ''} ${btn.selected ? 'selected' : ''}`;
      el.textContent = btn.label;
      el.addEventListener('click', () => handleUserAction({ text: btn.label, buttonId: btn.id }));
      buttonsEl.appendChild(el);
    }
  }

  function applyReply(reply) {
    for (const text of reply.messages || []) {
      appendMessage('bot', text);
    }
    currentButtons = reply.buttons || [];
    renderButtons();
    chatInput.placeholder = reply.placeholder || 'Type here...';
  }

  async function ensureSession() {
    if (sessionId && history.length > 0) {
      renderMessages();
      renderButtons();
      return;
    }

    renderMessages(true);
    try {
      const res = await fetch(`${API_URL}/api/chat/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId })
      });
      const json = await res.json();
      sessionId = json.sessionId;
      warnMin = json.warnMinutes || 5;
      expireMin = json.expireMinutes || 15;
      history = [];
      applyReply(json.reply);
      resetInactivityTimers();
    } catch {
      history = [];
      appendMessage(
        'bot',
        'Unable to connect to the Support Assistant server right now. Please contact Symnax IT directly: +91 9971902001 | c.us@symnax.com'
      );
    }
  }

  async function handleUserAction({ text = '', buttonId = '' }) {
    if (!sessionId) await ensureSession();
    if (text) appendMessage('user', text);
    currentButtons = [];
    renderButtons();
    renderMessages(true);
    resetInactivityTimers();

    try {
      const res = await fetch(`${API_URL}/api/chat/message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, text, buttonId })
      });
      const json = await res.json();
      if (json.sessionId) {
        sessionId = json.sessionId;
      }
      applyReply(json.reply);
    } catch {
      appendMessage(
        'bot',
        'Something went wrong connecting to the server. Please try again or contact Symnax IT: +91 9971902001 | c.us@symnax.com'
      );
      currentButtons = [{ id: 'action_main_menu', label: 'Main menu' }];
      renderButtons();
    }
  }

  launcher.addEventListener('click', () => {
    popup.classList.toggle('open');
    if (popup.classList.contains('open')) {
      ensureSession();
      chatInput.focus();
    }
  });

  closeBtn.addEventListener('click', () => popup.classList.remove('open'));
  menuBtn.addEventListener('click', () =>
    handleUserAction({ text: 'Main menu', buttonId: 'action_main_menu' })
  );

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = chatInput.value.trim();
    if (!val) return;
    chatInput.value = '';
    handleUserAction({ text: val });
  });
})();
