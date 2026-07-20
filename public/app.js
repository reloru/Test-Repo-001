(() => {
  const $ = (id) => document.getElementById(id);
  const log = $("log");
  const composer = $("composer");
  const textInput = $("textInput");
  const micBtn = $("micBtn");
  const actionTray = $("actionTray");
  const settingsDialog = $("settingsDialog");

  const store = {
    get token() { return localStorage.getItem("jarvis.token") ?? ""; },
    set token(v) { localStorage.setItem("jarvis.token", v); },
    get server() { return localStorage.getItem("jarvis.server") ?? location.origin; },
    set server(v) { localStorage.setItem("jarvis.server", v); },
    get sessionId() {
      let id = localStorage.getItem("jarvis.sessionId");
      if (!id) { id = "default"; localStorage.setItem("jarvis.sessionId", id); }
      return id;
    },
  };

  function addMessage(role, text) {
    const el = document.createElement("div");
    el.className = `msg ${role}`;
    el.textContent = text;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function renderActions(deviceActions, originalMessage) {
    actionTray.innerHTML = "";
    if (!deviceActions || deviceActions.length === 0) {
      actionTray.hidden = true;
      return;
    }
    actionTray.hidden = false;
    for (const action of deviceActions) {
      const chip = document.createElement("button");
      chip.className = "action-chip";
      chip.type = "button";
      chip.textContent = `▶ ${action.type.replace("_", " ")}${action.target ? ": " + action.target : ""}`;
      chip.addEventListener("click", () => {
        const status = window.JarvisActions.runDeviceAction(action);
        if (status === "shortcut-required") {
          addMessage("system", "That needs the Jarvis Shortcut for full iOS access - opening Shortcuts…");
          window.location.href = window.JarvisActions.iosShortcutHandoffUrl(originalMessage);
        } else {
          addMessage("system", status);
        }
      });
      actionTray.appendChild(chip);
    }
  }

  async function api(path, options = {}) {
    const res = await fetch(store.server.replace(/\/$/, "") + path, {
      ...options,
      headers: {
        "content-type": "application/json",
        ...(store.token ? { authorization: `Bearer ${store.token}` } : {}),
        ...(options.headers ?? {}),
      },
    });
    if (res.status === 401) throw new Error("Unauthorized - set your access token in Settings (⚙).");
    if (!res.ok) throw new Error(`Request failed (${res.status})`);
    return res.json();
  }

  async function sendMessage(message) {
    addMessage("user", message);
    textInput.value = "";
    const thinking = addMessage("assistant", "…");
    try {
      const result = await api("/api/chat", {
        method: "POST",
        body: JSON.stringify({ message, sessionId: store.sessionId }),
      });
      thinking.textContent = result.reply;
      renderActions(result.deviceActions, message);
    } catch (err) {
      thinking.textContent = err.message;
      thinking.classList.add("error");
    }
  }

  composer.addEventListener("submit", (e) => {
    e.preventDefault();
    const message = textInput.value.trim();
    if (message) sendMessage(message);
  });

  // --- Voice input (Android Chrome / desktop Chrome; not supported on iOS Safari) ---
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognition) {
    micBtn.hidden = false;
    const recognizer = new SpeechRecognition();
    recognizer.continuous = false;
    recognizer.interimResults = false;
    recognizer.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      textInput.value = transcript;
      sendMessage(transcript);
    };
    recognizer.onend = () => micBtn.classList.remove("recording");
    recognizer.onerror = () => micBtn.classList.remove("recording");
    micBtn.addEventListener("click", () => {
      micBtn.classList.add("recording");
      recognizer.start();
    });
  }

  // --- Settings dialog ---
  $("settingsBtn").addEventListener("click", () => {
    $("tokenInput").value = store.token;
    $("serverInput").value = store.server;
    loadMcpServers();
    settingsDialog.showModal();
  });

  $("saveSettingsBtn").addEventListener("click", () => {
    store.token = $("tokenInput").value.trim();
    store.server = $("serverInput").value.trim() || location.origin;
  });

  $("clearChatBtn").addEventListener("click", async () => {
    log.innerHTML = "";
    try {
      await api("/api/session/clear", { method: "POST", body: JSON.stringify({ sessionId: store.sessionId }) });
      addMessage("system", "Conversation cleared.");
    } catch (err) {
      addMessage("system", `Cleared locally (server clear failed: ${err.message})`);
    }
  });

  $("installShortcutBtn").addEventListener("click", () => {
    window.open("/docs/ios-shortcuts.html", "_blank");
  });

  async function loadMcpServers() {
    const listEl = $("mcpServerList");
    listEl.innerHTML = "<li>Loading…</li>";
    try {
      const servers = await api("/api/mcp-servers");
      listEl.innerHTML = "";
      if (servers.length === 0) {
        listEl.innerHTML = "<li>No MCP servers added yet.</li>";
        return;
      }
      for (const s of servers) {
        const li = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = `${s.name} — ${s.url}`;
        const del = document.createElement("button");
        del.textContent = "✕";
        del.type = "button";
        del.addEventListener("click", async () => {
          await api(`/api/mcp-servers/${s.id}`, { method: "DELETE" });
          loadMcpServers();
        });
        li.append(label, del);
        listEl.appendChild(li);
      }
    } catch (err) {
      listEl.innerHTML = `<li>${err.message}</li>`;
    }
  }

  $("mcpAddBtn").addEventListener("click", async () => {
    const name = $("mcpName").value.trim();
    const url = $("mcpUrl").value.trim();
    if (!name || !url) return;
    try {
      await api("/api/mcp-servers", { method: "POST", body: JSON.stringify({ name, url }) });
      $("mcpName").value = "";
      $("mcpUrl").value = "";
      loadMcpServers();
    } catch (err) {
      alert(err.message);
    }
  });

  // --- First-run prompt ---
  if (!store.token) {
    addMessage("system", "Welcome to Jarvis. Open Settings (⚙) and paste your access token to get started.");
  } else {
    addMessage("system", "Jarvis is ready. Try: \"set a timer for 5 minutes\" or \"open wifi settings\".");
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
})();
