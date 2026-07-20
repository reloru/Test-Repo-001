# CLAUDE.md — Jarvis, a personal AI phone assistant

This file is project memory. Keep it current as the project evolves - when you make an
architecture decision, ship a feature, hit a limitation, or learn something that would save the
next session time, write it down here rather than letting it live only in commit messages or
chat history.

**Owner:** Reed (reedrucka1993@gmail.com). Personal, single-user project - not multi-tenant.
**Live app:** https://jarvis-assistant.reloru.workers.dev
**Cloudflare account:** `Reloru@icloud.com's Account` (`bfadb24d6e09a43ae3187aa145992b68`)

## What this is

Jarvis is a personal "Jarvis"-style phone assistant, not a chatbot. It understands natural
language and **takes actions**: it manages its own notes/reminders/memory, and it hands off
native, on-device actions (alarms, timers, opening apps, opening Settings panes, writing into the
phone's real Notes app) to whichever platform bridge is available - a PWA on either phone, a
thin native wrapper app on Android, and Shortcuts on iOS. It replaces an earlier "Aura" project;
nothing from Aura was reused; this is a from-scratch rewrite. (There's also a leftover
`aura-assistant` Worker and `ASSISTANT_KV` KV namespace on the Cloudflare account from that
earlier attempt - untouched, not part of this project, safe to delete manually if you don't need
them.)

## Architecture decisions

### Why Cloudflare Workers + Durable Objects + D1 + KV + Workers AI, one Worker

Everything ships as a single Cloudflare Worker (`jarvis-assistant`) that serves three things from
one deployment:

1. The PWA (static assets under `public/`, served directly by the Workers static-assets layer -
   no separate Pages project, no CDN to manage).
2. The JSON API (`/api/*`) that the PWA, the Android app, and iOS Shortcuts all call.
3. An MCP server (`/mcp`) exposing the same tools to any MCP client.

Why this over alternatives:
- **One deployment, one URL, one bill.** No separate frontend host + backend host to keep in
  sync, no CORS configuration to maintain (same-origin for the two clients that matter).
- **Durable Objects give free, zero-setup per-conversation state.** `SessionAgent` (one DO per
  `sessionId`) keeps conversation history in its own embedded SQLite storage - no separate
  session store, no external DB round-trip on every message. DOs are available on the **Workers
  Free plan** (SQLite storage backend), so this costs nothing extra.
- **D1** holds everything that should survive and be queryable independent of any one
  conversation: notes, reminders, long-term memory facts, and the registry of external MCP
  servers. Free tier: 5M rows read/day, 100K rows written/day, 5GB storage - nowhere close to
  being hit by one person's assistant.
- **KV** is used narrowly, only as a short-lived cache for external MCP servers' tool lists
  (5 minute TTL) to avoid a `tools/list` round-trip to every registered MCP server on every chat
  turn. KV's free tier write limit (1,000/day) is exactly why it's *not* used for anything
  written on every request (that's what DO storage and D1 are for).
- **Workers AI** is the LLM provider, via the [Vercel AI SDK](https://ai-sdk.dev) and
  [`workers-ai-provider`](https://www.npmjs.com/package/workers-ai-provider) rather than calling
  `env.AI.run()` directly - `generateText()` + `tool()` + `stepCountIs()` handles the
  multi-step tool-calling loop (call tool → feed result back → let the model respond) correctly
  out of the box, instead of hand-rolling OpenAI-style `tool_calls` parsing against Workers AI's
  raw response shape.

### Why not Claude/OpenAI/Anthropic API for the LLM

The brief said "use my Cloudflare account as the backend" and didn't hand over a separate LLM API
key, so Workers AI is the default and everything runs on Cloudflare with zero external API
dependencies. The model is fully swappable in one place (`AI_MODEL` in `wrangler.jsonc`
`vars`) - see "Model choice" below for what was actually tried and why. If you get an Anthropic
API key later, swapping to Claude via `workers-ai-provider`'s sibling packages (or Cloudflare AI
Gateway proxying to Anthropic) would very likely improve tool-calling reliability further; it's a
small, isolated change (`src/agent/session-agent.ts`, the `workersai(...)` call) - see "Future
improvements."

### Why a PWA + platform-specific bridges instead of one native app (React Native/Expo etc.)

This was the central platform decision, and it's worth recording the reasoning:

- A single React Native/Expo codebase would still need **native builds per platform** to reach
  a phone. Building those requires either local Xcode/Android Studio (this sandbox has neither -
  no macOS, no Android SDK/emulator) or a cloud build service (Expo EAS Build) that needs its own
  account/credentials and, for iOS, an **Apple Developer Program membership ($99/yr)** to install
  on a real device at all (no Mac + no Apple ID credentials were available in this session).
- The user is on iPhone with **no terminal access**, so "build it yourself" was never an option
  for iOS - whatever ships has to be installable without a computer.
- A **PWA** ("Add to Home Screen") is installable on iOS and Android with nothing but a browser,
  today, from this deployment. That made it the only approach that could realistically reach both
  phones without any developer accounts or a Mac.
- iOS then still needs a way to reach actual system features (Settings, alarms) that Safari
  cannot touch. **Shortcuts** is Apple's own supported answer to that gap - see "Device actions."
- **Android** allows direct APK sideloading (no store, no signing authority required for a debug
  build), and GitHub Actions runners ship a full Android SDK, so a *real* native Android app
  could be built entirely in CI with no local Android tooling needed - see "Android app."

Net result: one shared web UI (`public/`) used by both the plain-browser PWA path and, unchanged,
inside the Android wrapper app's WebView - genuinely shared code where it counts (the actual
assistant UI and logic) - with platform-specific "hands" (Shortcuts on iOS, native Kotlin Intents
on Android) layered on top only where the OS requires it. This matches the brief's own guidance:
shared codebase where practical, platform-specific where the platform forces it.

### Model choice: what was tried, and why `@cf/zai-org/glm-4.7-flash`

Tool-calling reliability was tested directly against the live deployment (not just read from
docs) before settling on a default:

| Model | Result |
| --- | --- |
| `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | Works, but unreliable: one run called the same `device_action` tool 6 times in a row (hit the step cap) before answering; another run skipped calling the tool at all. Flags itself as supporting function calling, but the behavior wasn't consistent enough for a "just do the thing" assistant. |
| `@cf/zai-org/glm-5.2` | Errored immediately: `5035: This model requires a Workers Paid plan`. Cloudflare's newest/largest agentic model is gated behind the $5/mo plan - see "Costs." |
| `@hf/nousresearch/hermes-2-pro-mistral-7b` | Errored immediately: `5028: This model was deprecated on 2026-05-30`. Historically a common recommendation for Workers AI function calling; no longer available. |
| `@cf/zai-org/glm-4.7-flash` | **Chosen.** Free-tier eligible, consistently made exactly one correct tool call across repeated tests (`set_timer`, `open_settings`, `remember_fact`/`recall_facts` round-tripped correctly across turns in the same session), and answered in ~2-3s. One observed quirk: as a reasoning model it can leak a `<think>...</think>` block into its answer - `src/agent/session-agent.ts` strips this (`stripThinking()`) before the reply is spoken/shown. |

Two defensive measures are also in place regardless of model, since even the chosen model isn't
guaranteed perfect: the system prompt explicitly instructs "call each tool at most once, then
stop," and `MAX_TOOL_STEPS = 4` in `src/agent/session-agent.ts` hard-caps how many tool-calling
rounds one turn can take (cost and latency ceiling even if a model misbehaves).

**If you upgrade to Workers Paid**, `@cf/zai-org/glm-5.2` (1M token context, built specifically
for agentic/tool-calling workloads) is worth re-testing as the default - change `AI_MODEL` in
`wrangler.jsonc` and redeploy. Nothing else needs to change.

### Device actions: how Jarvis controls the phone

The Worker can never touch a phone directly - it's a server. Every tool that needs to *do*
something on-device (not just read/write Jarvis's own D1 data) returns a `DeviceAction` -
`{ type, target?, params? }` (see `src/types.ts`) - which the client is responsible for actually
executing. This is the one idea the whole cross-platform story hangs off:

```
User → client (PWA/Android/Shortcuts) → POST /api/chat or /api/shortcut → agent loop (Workers AI
  + tools) → DeviceAction JSON → back to the SAME client → client performs the real action
```

`type` is one of `open_app | open_settings | set_alarm | set_timer | create_note | open_url`.
Each client implements its own executor for these:

- **`public/actions.js`** (plain browser / PWA path, used on both iOS and Android Safari/Chrome):
  best-effort only. Android gets real `intent://` URLs (Settings panes, `ACTION_SET_ALARM`,
  `ACTION_SET_TIMER`, share-sheet for notes) which Chrome supports launching from a page. iOS
  Safari is sandboxed away from almost all of this - only a handful of Apple's own apps expose a
  public URL scheme reachable from Safari (Notes, Maps, Calendar, Reminders); anything else
  (Settings, alarms, timers) shows a "Run in Shortcuts" handoff instead
  (`shortcuts://run-shortcut?name=Jarvis&text=...`).
- **`android/`** native wrapper app: same web UI in a WebView, but `JarvisNativeBridge.kt` is
  injected as `window.JarvisNative`, so `actions.js` calls real Android `Intent`s
  (`AlarmClock.ACTION_SET_ALARM`, `Settings.ACTION_WIFI_SETTINGS`, etc.) instead of the `intent://`
  URL workaround. Much more reliable than the browser path. See "Android app."
- **iOS Shortcuts**: a one-time shortcut you build in the Shortcuts app calls `/api/shortcut`
  (a response shape tailored for easy branching in Shortcuts' UI) and maps the returned `action`
  onto native Shortcuts actions (`Set Alarm`, `Start Timer`, `Create Note`, `Show Settings`). Full
  build instructions: `docs/ios-shortcuts.md` (and a live, in-app copy at `/docs/ios-shortcuts.html`).

Adding a new device-action type or target needs **no server-side schema change beyond
`src/tools/specs.ts`** (`target` is a freeform string) - only the client executors need a new
branch for a new target.

## Repository structure

```
src/                      Cloudflare Worker (TypeScript)
  index.ts                 Routing, auth gate, static-asset fallthrough
  auth.ts                  Shared bearer-token check
  types.ts                 Env bindings, DeviceAction/ChatMessage/ChatResponse types
  data/                     D1 access: notes.ts, reminders.ts, memory.ts, mcpServers.ts
  tools/
    core.ts                 Tool implementations (plain functions, env + args -> ToolResult)
    specs.ts                 Single source of truth: one zod schema + description per tool
    registry.ts               Builds the AI-SDK ToolSet each turn (built-in + external MCP tools)
  agent/
    session-agent.ts          SessionAgent Durable Object: history + the tool-calling loop
  mcp/
    server.ts                 JarvisMCP (McpAgent): exposes tools/specs.ts over MCP
    client.ts                 Minimal MCP client used to CONSUME external MCP servers
migrations/0001_init.sql   D1 schema (notes, reminders, memory, mcp_servers)
public/                    The PWA (vanilla HTML/CSS/JS, no build step)
  index.html, style.css, app.js, actions.js, sw.js, manifest.webmanifest
  docs/ios-shortcuts.html   In-app Shortcuts setup guide
  icons/                    Generated app icons (orbit/dot motif)
android/                   Native Android wrapper app (Kotlin, Gradle - see "Android app")
docs/ios-shortcuts.md      Full iOS Shortcuts build recipe (repo copy)
.github/workflows/
  android-build.yml         CI: assembles a debug APK, uploads as a build artifact
  worker-typecheck.yml       CI: `tsc --noEmit` on every push/PR touching src/
wrangler.jsonc             Worker config: bindings, vars, assets, migrations
```

## Environment setup

Requirements: Node 22+, a Cloudflare account with `CLOUDFLARE_API_TOKEN` (wide-access token used
throughout this session) and `CLOUDFLARE_ACCOUNT_ID` available as env vars - `wrangler` picks
these up automatically, no `wrangler login` needed.

```bash
npm install
npm run typecheck        # tsc --noEmit
npm run dev               # wrangler dev (local, uses --local D1/DO by default)
```

Local dev note: `wrangler dev` runs D1/DO against local emulated storage by default, separate
from the remote database - run `npm run db:migrate:local` once to apply the schema locally too.

## Deployment process

Deployment is **direct `wrangler deploy` from a trusted shell**, not a GitHub Actions pipeline -
deliberately. Reasoning: this session already has a real, wide-access Cloudflare API token
available directly; adding a GitHub Actions deploy workflow would mean copying that same token
into a GitHub Actions secret (a second place it can leak from) for no functional benefit at
single-user scale, where deploys are infrequent and manual review before each one is cheap. `gh`/
GitHub Actions *is* used for CI checks (typecheck, Android build) since those don't need
production credentials. See "Future improvements" for wiring up `wrangler-action` for CD later if
that changes.

**To deploy:**
```bash
npm run deploy            # = wrangler deploy
```
That's it for a code-only change. One-time / occasional steps:
```bash
# Apply a new D1 migration (add the .sql file to migrations/ first)
npx wrangler d1 migrations apply jarvis-db --remote

# Rotate or (re)set the shared access token
npx wrangler secret put ASSISTANT_TOKEN
```

**Provisioned Cloudflare resources** (already created, referenced by ID in `wrangler.jsonc`):
- Worker: `jarvis-assistant` → `https://jarvis-assistant.reloru.workers.dev`
- D1 database: `jarvis-db` (`c8652595-83a2-41b8-b53d-25785ecac26b`)
- KV namespace: `jarvis-kv` (`e86d6fb0447f43c6947bbdc8d22564d0`)
- Durable Object classes: `SessionAgent`, `JarvisMCP` (both SQLite-backed, both free-tier eligible)
- Secret: `ASSISTANT_TOKEN` (set; the value is only in your password manager / wherever you saved
  it when it was generated - it is not stored in this repo)

No custom domain is configured - `*.workers.dev` is exactly what the brief asked for.

## MCP

Jarvis is both an MCP **server** (its own tools are reachable by any MCP client) and an MCP
**client** (it can call tools on other MCP servers you register).

**Server URL:** `https://jarvis-assistant.reloru.workers.dev/mcp` (Streamable HTTP transport).
Auth: same shared bearer token as the REST API - send `Authorization: Bearer <ASSISTANT_TOKEN>`.
No MCP-specific OAuth is implemented (see "Known limitations") since this is single-user.

Point any MCP client (Claude Desktop, the Claude mobile/web app's custom connectors, another
agent) at that URL with that header and it gets all 11 built-in tools: `create_note`,
`list_notes`, `update_note`, `delete_note`, `create_reminder`, `list_reminders`,
`delete_reminder`, `remember_fact`, `recall_facts`, `forget_fact`, `device_action`.

**Adding an external MCP server** (so Jarvis's own agent loop can call ITS tools too): use the
Settings panel in the PWA, or directly:
```bash
curl -X POST https://jarvis-assistant.reloru.workers.dev/api/mcp-servers \
  -H "authorization: Bearer $ASSISTANT_TOKEN" -H "content-type: application/json" \
  -d '{"name":"my-server","url":"https://example.com/mcp","token":"optional-bearer-token"}'
```
Registered servers are stored in D1 (`mcp_servers` table). On each chat turn, `buildToolSet()`
(`src/tools/registry.ts`) lists tools from every enabled server (5-minute KV cache per server,
so a flaky/slow external server doesn't add latency to every single message) and merges them into
the model's tool list, namespaced as `ext_<server-name>_<tool-name>` to avoid collisions with
built-ins. If a server is unreachable, it's silently skipped for that turn (logged via
`console.error`, visible in `wrangler tail`) rather than failing the whole chat request.

The MCP client implementation (`src/mcp/client.ts`) is intentionally minimal: JSON-RPC 2.0 over
the Streamable HTTP transport, `initialize` → `tools/list` / `tools/call`. No resources, prompts,
sampling, elicitation, or resumable-stream support - fine for calling well-behaved tool servers,
not a general-purpose MCP client.

## Costs and potential future expenses

Verified against current Cloudflare pricing docs, not estimated:

- **Workers AI**: 10,000 free neurons/day on *any* plan (Free or Paid), then $0.011/1,000
  neurons - requires the Paid plan to go over the free daily allocation at all. A short
  tool-calling turn with `glm-4.7-flash` is a small fraction of that daily allowance; personal,
  moderate use should stay free indefinitely. Monitor actual usage in the
  [Workers AI dashboard](https://dash.cloudflare.com/?to=/:account/ai/workers-ai).
- **Some Workers AI models require the $5/mo Workers Paid plan outright**, independent of the
  neuron allowance - confirmed directly: `@cf/zai-org/glm-5.2` refused every request with
  `5035: This model requires a Workers Paid plan`. **If you want to use GLM-5.2 (Cloudflare's
  current flagship agentic model, likely the most reliable tool-caller available) instead of the
  free-tier `glm-4.7-flash`, you need to upgrade to Workers Paid ($5/mo) - tell me and I'll flip
  the model over immediately once you have.**
- **D1**: free tier is 5M rows read/day, 100K rows written/day, 5GB storage. A personal
  notes/reminders/memory store will not come close.
- **KV**: free tier 100K reads/day, 1K writes/day, 1GB storage. Only used for a small
  external-MCP-tool-list cache here, so this is nowhere near a concern either.
- **Durable Objects**: free-tier eligible (SQLite storage backend, used here) on the Workers Free
  plan - no forced upgrade for the session/MCP Durable Objects this project relies on.
- **Static assets** (the PWA): served directly by Workers, no separate hosting cost.
- **Net**: this project should run at **$0/month** on the Workers Free plan under normal personal
  use. The only thing that would force a cost is (a) choosing a paid-plan-only model like GLM-5.2,
  or (b) genuinely heavy daily usage pushing past the free Workers AI neuron allocation - both are
  visible in the Cloudflare dashboard before they'd ever surprise you with a bill (Workers AI
  simply errors instead of silently overcharging when a plan doesn't support a model/usage level).

## Known limitations

- **No push-delivered reminders yet.** `create_reminder` stores a reminder in D1 but nothing
  fires a notification at `due_at` - there's no cron/alarm wired to it. For truly time-critical
  things ("wake me up"), Jarvis routes to `device_action` → the OS's own alarm/timer instead
  (reliable, no infra needed) rather than a soft reminder. See "Future improvements" for the Web
  Push plan for the reminder case specifically.
- **`open_app`/`open_settings` targets are a fixed, hand-maintained list**, not truly dynamic -
  this is a real constraint of both Android's Chrome `intent://` bridge and iOS Shortcuts (which
  picks a destination app/pane at *build* time, not from a runtime string), not something the
  server side can fix. Extending coverage means adding a branch in `public/actions.js`,
  `android/.../JarvisNativeBridge.kt`, and/or the Shortcuts If/Else ladder - the server-side
  `device_action` tool already accepts any freeform `target` string.
- **Single shared bearer token, no OAuth, no per-device revocation.** Fine for one person; the
  token lives in `localStorage` on each client and, for iOS, in plaintext inside the Shortcut
  itself (Apple gives no better option for a personal automation). If the token needs to be
  revoked, rotate it with `wrangler secret put ASSISTANT_TOKEN` and re-enter it on every client.
- **Tool-calling isn't perfectly reliable.** Even the chosen model (`glm-4.7-flash`) is an LLM,
  not a deterministic system - occasional missed or duplicate tool calls are possible despite the
  mitigations in place (explicit prompt instruction + 4-step cap). Treat responses as "probably
  did the right thing," and check the action chip / spoken confirmation.
- **The Android app is an unsigned debug build.** CI (`android-build.yml`) produces
  `app-debug.apk`, installable via direct sideload (enable "install unknown apps" for whatever
  app you transfer it with) but not distributable through the Play Store as-is - that needs a
  release keystore and Play Console listing, not currently set up.
- **No local Android/iOS dev environment in this sandbox.** The Android app was built and
  typechecked in CI (real Android SDK on the GitHub Actions runner) but never run on an actual
  device from this session - please sideload-test on your friend's Android phone before relying
  on it. The PWA and iOS Shortcuts path likewise weren't visually verified on a physical iPhone,
  only via `curl` against the deployed API and manual reasoning about Safari/Shortcuts behavior -
  please try it end-to-end on your phone and report anything that doesn't match this doc.
- **No rate limiting / abuse protection** beyond the bearer token. Not a concern for personal use
  behind a secret token, but worth knowing if the token ever leaks.
- **No automated CD.** Deploys are manual (`wrangler deploy`) by design - see "Deployment
  process" for why.

## Future improvements

Roughly in the order they'd be worth doing:

1. **Web Push for reminders.** VAPID keys + a Durable Object alarm per reminder to actually
   notify at `due_at`, delivered to the installed PWA (works on Android Chrome and iOS 16.4+
   Safari home-screen PWAs). Deliberately not built yet - it's real crypto (RFC 8291 payload
   encryption) that couldn't be verified end-to-end against a real push service from this
   sandbox, so it was left as a clearly-scoped gap rather than shipped un-tested.
2. **Re-evaluate `@cf/zai-org/glm-5.2` as the default model** if/when the account is on Workers
   Paid - likely meaningfully more reliable tool-calling than the current free-tier model.
3. **Signed Android release build + Play Console internal testing track**, so updates don't
   require re-sideloading an APK by hand.
4. **iOS: revisit EAS Build** (Expo's cloud build service) if an Apple Developer Program
   membership is ever set up - could produce a real native iOS app (still going through
   TestFlight, since there's no other install path without a paid account), which would remove
   the Shortcuts-ladder limitation for `open_app`/`open_settings`.
5. **GitHub Actions CD for the Worker** (`wrangler-action` + repo secrets for
   `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID`) once deploy frequency justifies it.
6. **Streaming responses** (SSE/WebSocket) instead of a single blocking `/api/chat` round trip -
   would make the PWA feel more responsive, especially for longer replies.
7. **MCP OAuth** if this is ever shared with anyone beyond one person.
8. **A small admin view for notes/reminders** beyond the raw REST API (currently only reachable
   via the assistant itself or `curl`).

## Privacy and security notes

- All personal data (notes, reminders, remembered facts, conversation history) lives in this
  Cloudflare account's D1 database and Durable Object storage - not sent to any third party
  beyond Cloudflare itself and whatever external MCP servers you explicitly register.
- The bearer token is the only access control. Treat it like a password: don't paste it into
  anywhere untrusted, and rotate it (`wrangler secret put ASSISTANT_TOKEN`) if you suspect it
  leaked.
- The iOS Shortcut stores the token in plain text as part of the Shortcut's own steps - this is
  an Apple Shortcuts constraint, not something Jarvis can encrypt further. Don't share the
  Shortcut file with anyone.
- `external MCP servers` you register get called with whatever token you give them stored in D1
  (not encrypted at the application layer, relies on Cloudflare's storage-at-rest); only add MCP
  servers you trust.
- The Android app requests `RECORD_AUDIO` (for voice input) and `POST_NOTIFICATIONS` (for future
  reminder push) permissions - both are used only for their stated purpose, nothing is uploaded
  except the text Jarvis needs to answer you.
