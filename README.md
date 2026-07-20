# Aura — Universal AI Phone Assistant (PWA)

A voice-first AI assistant that runs on **both Android and iPhone** as an
installable Progressive Web App. Press the mic, speak, and the assistant
answers out loud — with conversation memory and tool calling (weather, time,
notes) handled server-side on Cloudflare.

```
┌─────────────────────────┐         ┌──────────────────────────────────────┐
│  PWA (Cloudflare Pages) │  HTTPS  │  API (Cloudflare Worker)             │
│  React + TS + Tailwind  │────────▶│  CORS · validation · rate limit (KV) │
│  Web Speech STT/TTS     │         │            │                         │
│  Service worker/offline │         │            ▼                         │
└─────────────────────────┘         │  Durable Object: ConversationSession │
                                    │  (memory, one object per session)    │
                                    │            │                         │
                                    │            ▼                         │
                                    │  Claude API + tool loop              │
                                    │  (weather · datetime · notes in KV)  │
                                    └──────────────────────────────────────┘
```

## Features

- 🎤 **Voice assistant** — press-to-talk speech recognition (Web Speech API),
  replies spoken back with text-to-speech; typed input as a fallback.
- 🧠 **AI backend** — Cloudflare Worker calls Claude server-side (the API key
  never reaches the browser), with per-session conversation memory in a
  Durable Object.
- 🔧 **Tool calling** — the assistant can check the weather, tell the time,
  and save/list notes; new tools are one small file each (see below).
- 📱 **Installable PWA** — manifest, service worker, offline fallback,
  Android + iOS home-screen install, dark mode, safe-area-aware mobile UI.
- 🔒 **Security** — secrets server-side only, CORS origin allowlist, request
  validation, KV-backed per-IP rate limiting.

## Project structure

```
├── frontend/                 # React + TypeScript + Tailwind PWA (Cloudflare Pages)
│   ├── index.html            # PWA meta tags (manifest, apple-touch-icon, theme)
│   ├── public/
│   │   ├── manifest.webmanifest
│   │   ├── sw.js             # service worker (offline shell, asset caching)
│   │   ├── offline.html      # offline fallback page
│   │   └── icons/            # generated PNG icons
│   └── src/
│       ├── App.tsx           # layout: header, conversation, mic, input, settings
│       ├── components/       # Header, ConversationView, VoiceButton, SettingsPanel…
│       ├── hooks/useAssistant.ts   # idle→listening→thinking→speaking state machine
│       └── lib/              # api.ts (fetch), speech.ts (STT/TTS), storage.ts
├── worker/                   # Cloudflare Worker API (wrangler)
│   ├── wrangler.toml         # DO + KV bindings, vars
│   └── src/
│       ├── index.ts          # routes, CORS, validation, rate limiting
│       ├── session.ts        # ConversationSession Durable Object
│       ├── ai.ts             # Claude call + tool-use loop
│       ├── rateLimit.ts      # KV fixed-window limiter
│       └── tools/            # tool registry + weather, datetime, notes
├── scripts/generate-icons.mjs  # dependency-free PNG icon generator
└── CLAUDE.md                 # project guide + build log for AI assistants
```

## Local development

Prerequisites: Node 20+ and an Anthropic API key.

```bash
npm install

# 1. Backend — create worker/.dev.vars with your key (see .dev.vars.example):
#      ANTHROPIC_API_KEY=sk-ant-...
npm run dev:worker      # wrangler dev on http://localhost:8787

# 2. Frontend (separate terminal) — Vite proxies /api to :8787 automatically:
npm run dev:frontend    # http://localhost:5173
```

Notes:

- `wrangler dev` runs the Durable Object and KV locally — no Cloudflare
  account needed until you deploy.
- Speech recognition needs Chrome/Edge (or Safari on iOS 14.5+). On Firefox
  the app automatically falls back to typed input.
- Mic access requires a secure context; `localhost` counts as secure.

## Deploying to Cloudflare

### 1. Backend (Worker)

```bash
cd worker

# One-time: create the KV namespace and paste its id into wrangler.toml
npx wrangler kv namespace create ASSISTANT_KV

# One-time: store the Anthropic API key as a secret (never in git)
npx wrangler secret put ANTHROPIC_API_KEY

npx wrangler deploy
```

Note the deployed URL, e.g. `https://assistant-worker.<your-subdomain>.workers.dev`.

### 2. Frontend (Pages)

In the Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to
Git**, select this repo and configure:

| Setting                | Value            |
| ---------------------- | ---------------- |
| Root directory         | `frontend`       |
| Build command          | `npm run build`  |
| Build output directory | `dist`           |
| Env var `VITE_API_BASE_URL` | your Worker URL from step 1 |

(Or deploy from the CLI: `cd frontend && VITE_API_BASE_URL=https://... npm run build && npx wrangler pages deploy dist`.)

### 3. Connect them

Add the Pages URL to the Worker's CORS allowlist in `worker/wrangler.toml`:

```toml
ALLOWED_ORIGINS = "https://your-app.pages.dev,http://localhost:5173"
```

then `npx wrangler deploy` again.

### Environment variables & secrets

| Where    | Name                    | Purpose                                        |
| -------- | ----------------------- | ---------------------------------------------- |
| Worker   | `ANTHROPIC_API_KEY`     | **Secret** (`wrangler secret put`) — Claude API key |
| Worker   | `ALLOWED_ORIGINS`       | Comma-separated CORS allowlist                 |
| Worker   | `CLAUDE_MODEL`          | Model ID (default `claude-opus-4-8`)           |
| Worker   | `RATE_LIMIT_PER_MINUTE` | Per-IP request budget                          |
| Pages    | `VITE_API_BASE_URL`     | Build-time Worker URL baked into the frontend  |

## Installing on your phone

- **Android (Chrome):** open the site → menu → **Add to Home screen** (or the
  automatic install prompt). Launches standalone with the app icon.
- **iPhone (Safari):** open the site → Share → **Add to Home Screen**. The
  `apple-mobile-web-app-*` tags make it launch full-screen like an app.

## Adding a new assistant tool

Tools live in `worker/src/tools/`. Each one is a definition (JSON schema shown
to Claude) plus an `execute` function that runs on the Worker:

```ts
// worker/src/tools/reminders.ts
import type { AssistantTool } from "./index";

export const createReminderTool: AssistantTool = {
  definition: {
    name: "create_reminder",
    description: "Create a reminder. Call this when the user asks to be reminded of something at a time.",
    input_schema: {
      type: "object",
      properties: {
        text: { type: "string", description: "What to remind about" },
        when: { type: "string", description: "ISO 8601 datetime" },
      },
      required: ["text", "when"],
    },
  },
  async execute(input, ctx) {
    // ctx.env gives you KV / D1 / fetch to external APIs; ctx.sessionId scopes data.
    return `Reminder saved for ${input.when}: ${input.text}`;
  },
};
```

Then register it in `worker/src/tools/index.ts`:

```ts
const tools: AssistantTool[] = [..., createReminderTool];
```

That's it — the agent loop advertises all registered tools to Claude
automatically. The same pattern extends to calendar, smart-home, and web
search integrations; put credentials in Worker secrets and call the external
API inside `execute`.

## Wrapping as a native app later

The frontend is a plain static bundle talking to an HTTPS API, so it drops
into native wrappers without changes:

- **Android:** a [Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity/)
  (e.g. via Bubblewrap) can ship the deployed PWA to the Play Store.
- **iOS:** a Capacitor shell (`@capacitor/ios`) can load the same build; swap
  `lib/speech.ts` for a native speech plugin if deeper voice integration is
  wanted.

## Useful commands

| Command                  | What it does                              |
| ------------------------ | ----------------------------------------- |
| `npm run dev:frontend`   | Vite dev server (proxies `/api`)          |
| `npm run dev:worker`     | Local Worker + DO + KV via wrangler       |
| `npm run build`          | Typecheck + production frontend build     |
| `npm run typecheck`      | Typecheck both workspaces                 |
| `npm run icons`          | Regenerate PWA icons                      |
| `npm run deploy:worker`  | Deploy the Worker                         |
