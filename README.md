# Jarvis

A personal AI phone assistant - not a chatbot. It understands natural language and takes real
actions: manages its own notes/reminders/memory, sets native alarms and timers, opens apps and
Settings panes, and writes into your phone's actual Notes app. Built on Cloudflare (Workers,
Durable Objects, D1, KV, Workers AI) with an MCP-compatible tool interface, a cross-platform PWA,
an Android companion app, and an iOS Shortcuts bridge.

**Live app:** https://jarvis-assistant.reloru.workers.dev

See [`CLAUDE.md`](./CLAUDE.md) for architecture, deployment, MCP configuration, costs, and known
limitations - it's the living reference for this project. iOS Shortcuts setup:
[`docs/ios-shortcuts.md`](./docs/ios-shortcuts.md).

## Quick start (development)

```bash
npm install
npm run typecheck
npm run dev        # wrangler dev
```

Deploying, provisioning Cloudflare resources, and the Android build are all documented in
`CLAUDE.md`.
