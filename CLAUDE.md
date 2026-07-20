# CLAUDE.md

Guidance for Claude Code (and other AI assistants) working in this repository,
plus the build log for how the project got here.

## What this project is

**Aura** — a universal AI phone assistant delivered as a Progressive Web App.
It works on Android and iPhone via the browser / home-screen install, and is
designed so it can later be wrapped into native apps (TWA on Android,
Capacitor on iOS) without frontend changes.

- **Frontend** (`frontend/`): React 18 + TypeScript + Tailwind CSS, built with
  Vite, hosted on **Cloudflare Pages**. Voice input via the Web Speech API
  (SpeechRecognition), voice output via speechSynthesis. Full PWA: manifest,
  service worker, offline fallback, dark mode, mobile-first UI.
- **Backend** (`worker/`): **Cloudflare Worker** API. Calls Claude via the
  official `@anthropic-ai/sdk` with a manual tool-use loop. One **Durable
  Object** (`ConversationSession`) per session holds conversation memory.
  **KV** (`ASSISTANT_KV`) backs rate limiting and the notes tool.
- **Docs**: `README.md` has setup/deploy instructions; this file has
  architecture rationale and conventions.

## Commands

| Command                 | Purpose                                          |
| ----------------------- | ------------------------------------------------ |
| `npm install`           | Install both workspaces (npm workspaces)         |
| `npm run typecheck`     | Typecheck frontend + worker — run before commits |
| `npm run build`         | Production frontend build (includes typecheck)   |
| `npm run dev:worker`    | `wrangler dev` on :8787 (needs `worker/.dev.vars` with `ANTHROPIC_API_KEY`) |
| `npm run dev:frontend`  | Vite on :5173, proxies `/api` → :8787            |
| `npm run icons`         | Regenerate PWA icons (`scripts/generate-icons.mjs`) |
| `cd worker && npx wrangler deploy --dry-run --outdir /tmp/out` | Validate worker bundle/config without deploying |

There is no test suite yet; verification is `npm run typecheck`, `npm run
build`, and the wrangler dry run above.

## Architecture decisions (read before changing things)

1. **API keys never reach the browser.** `ANTHROPIC_API_KEY` is a Worker
   secret (`wrangler secret put`). The frontend only ever calls our own
   `/api/*` endpoints. Do not add any direct model calls to the frontend.
2. **One Durable Object per session** — `idFromName(sessionId)`. The DO
   serializes turns (no interleaved writes) and stores history in DO storage.
   The session ID is a client-generated UUID kept in `localStorage`
   (`aura.sessionId`); there are no user accounts yet. Server-side validation
   only accepts `[a-zA-Z0-9-]{8,64}`.
3. **History stores plain text turns only.** The DO keeps
   `{role, content, timestamp}` for user text and final assistant text.
   Intermediate `tool_use` / `tool_result` blocks live only within a single
   turn in `ai.ts`. This makes trimming (`MAX_HISTORY_MESSAGES = 30`) safe —
   you can never orphan a `tool_use` from its paired `tool_result`. Keep it
   that way unless you also implement pair-aware trimming.
4. **Model calls** (`worker/src/ai.ts`): `claude-opus-4-8` by default
   (configurable via the `CLAUDE_MODEL` var), `max_tokens: 2048` (replies are
   deliberately short — they're spoken aloud), no `thinking` parameter (on
   Opus 4.8 omitting it means no thinking; this is a latency choice for
   voice), manual tool loop capped at 5 iterations, `stop_reason === "refusal"`
   handled explicitly. The system prompt enforces TTS-friendly output: no
   markdown, no lists, no URLs.
5. **Tools are a registry** (`worker/src/tools/index.ts`): each tool is a file
   exporting `{definition, execute}` and one entry in the `tools` array.
   `execute` receives `(input, ctx)` where `ctx = {env, sessionId}`. Tool
   errors are returned to Claude as `is_error: true` tool results, not thrown.
   Current tools: `get_current_datetime`, `get_weather` (Open-Meteo, no key),
   `save_note` / `list_notes` (KV, keyed by session).
6. **Rate limiting** is a KV fixed window per client IP
   (`RATE_LIMIT_PER_MINUTE`, default 20/min). KV is eventually consistent, so
   it's a soft limit by design.
7. **CORS** is an explicit origin allowlist (`ALLOWED_ORIGINS` var). New
   frontend deployments must be added there or every request fails CORS.
8. **Service worker** (`frontend/public/sw.js`): network-first for
   navigations (fallback: cached shell → `offline.html`), cache-first for
   static assets, **never caches `/api/*`**. Bump `CACHE_VERSION` when
   changing cached shell behavior. It is only registered in production builds.
9. **Speech** (`frontend/src/lib/speech.ts`): SpeechRecognition is
   webkit-prefixed and unavailable on Firefox — the UI must always keep the
   typed-input fallback working. TS's DOM lib has no SpeechRecognition types,
   so the file carries minimal local typings.
10. **Icons are generated, not hand-drawn.** `scripts/generate-icons.mjs` is a
    zero-dependency PNG encoder (zlib + hand-rolled chunks). Edit the script
    and re-run `npm run icons`; don't binary-edit the PNGs.

## Conventions

- TypeScript `strict` everywhere; both workspaces must pass `npm run typecheck`.
- Use the SDK's types (`Anthropic.MessageParam`, `Anthropic.Tool`,
  `Anthropic.ToolUseBlock`, …) — don't redefine equivalents.
- Frontend state lives in `useAssistant` (the
  idle → listening → thinking → speaking machine); components stay
  presentational.
- Secrets: never commit `.dev.vars` / `.env`; `worker/.dev.vars.example`
  documents what's needed.
- `worker/wrangler.toml` ships with a placeholder KV id
  (`REPLACE_WITH_YOUR_KV_NAMESPACE_ID`) — real ids are per-account and set at
  deploy time.

## Build log

### 2026-07-20 — Initial build (Claude Code session)

Everything in this repo was created today from an empty repository (only a
stub README and issue templates existed). In order:

1. **Planning & setup** — inspected the empty repo, chose the stack per the
   project brief: React/TS/Tailwind PWA on Pages, Worker + Durable Objects +
   KV backend, Claude as the AI provider via `@anthropic-ai/sdk` (consulted
   the current Claude API reference for model IDs and the tool-use loop
   pattern; default model set to `claude-opus-4-8`).
2. **Monorepo scaffolding** — root `package.json` with npm workspaces
   (`frontend`, `worker`), `.gitignore`.
3. **Worker backend** — `wrangler.toml` (DO binding + SQLite-backed DO
   migration, KV binding, vars), `src/index.ts` (routing: `POST /api/chat`,
   `GET /api/history`, `DELETE /api/session`, `GET /api/health`; CORS
   allowlist; input validation; 429s with `Retry-After`),
   `src/rateLimit.ts` (KV fixed window), `src/session.ts`
   (`ConversationSession` DO), `src/ai.ts` (Claude call + manual tool loop +
   refusal handling), `src/tools/` (registry + datetime, weather via
   Open-Meteo, notes via KV).
4. **Frontend PWA** — Vite + React + Tailwind config (dark mode via `class`),
   `index.html` with manifest/apple-touch meta, `manifest.webmanifest`,
   hand-written `sw.js` + `offline.html`, speech wrappers, API client,
   localStorage persistence (settings, session ID, message cache),
   `useAssistant` hook, components (Header, ConversationView, MessageBubble,
   VoiceButton, TextInput, SettingsPanel with voice/rate/theme controls).
5. **Icons** — wrote `scripts/generate-icons.mjs` (dependency-free PNG
   encoder; Pillow wasn't available in the build environment) producing
   192/512/maskable-512/apple-touch-180 icons; visually verified the output.
6. **Verification** — `npm install` (fixed `@anthropic-ai/sdk` to a published
   version, `^0.112.0`), fixed one type-widening error in `session.ts`
   (`role` literal types), then: both workspaces typecheck clean, frontend
   production build succeeds (~158 KB JS), and `wrangler deploy --dry-run`
   validates the worker bundle and all bindings.
7. **Docs** — rewrote `README.md` (features, structure, local dev, Cloudflare
   deployment, env vars, phone install, how to add tools, native wrapping
   path) and created this `CLAUDE.md`.
8. **Not done today (deliberate scope cuts):** no automated tests, no user
   auth (sessions are anonymous UUIDs), no D1 database (KV covers current
   needs; D1 is the natural next step if notes/reminders grow relational),
   no streaming responses (voice replies are short; add SSE later if wanted),
   and the calendar/reminders/smart-home/web-search tools are documented
   patterns rather than implementations.
