# iOS Shortcuts bridge

iOS sandboxes Safari (and any PWA running inside it) away from Settings, the alarm clock, and
most other apps - there is no web API that opens `Settings > Wi-Fi` or sets a native alarm.
Apple's own supported workaround for "let an app trigger system actions" **is** the Shortcuts
app, so that's what Jarvis uses on iPhone: the Worker does the thinking (`POST /api/shortcut`)
and returns a small JSON action, and a Shortcut you build once does the actual doing, using
Shortcuts' first-class actions for alarms, timers, notes, and Settings panes.

This also gets you hands-free "Hey Siri, Jarvis" invocation and an Action Button binding
(iPhone 15 Pro and newer) for free, since both just run a Shortcut.

## What `/api/shortcut` returns

```json
{
  "reply": "Timer set for 5 minutes.",
  "action": "set_timer",
  "target": "",
  "params": { "seconds": 300, "label": "" }
}
```

`action` is one of `none, open_app, open_settings, set_alarm, set_timer, create_note, open_url`.

## Build the "Jarvis" shortcut

Open the **Shortcuts** app → **+** → name it exactly **Jarvis** (the PWA's "Run in Shortcuts"
handoff and any Siri phrase both target this exact name).

1. **Dictate Text** - add this action first. Leave "Stop Listening" on "After Pause". This is
   what Siri/the Action Button will use to capture what you say. (If you'd rather type, you can
   swap this for "Ask for Input" with type Text.)
2. **Get Contents of URL**
   - URL: `https://<your-worker>.reloru.workers.dev/api/shortcut`
   - Method: `POST`
   - Headers: `Authorization: Bearer <your ASSISTANT_TOKEN>`, `Content-Type: application/json`
   - Request Body: JSON -
     - `message` → tap the field, "Select Variable" → **Dictated Text**
     - `sessionId` → `default` (plain text - keeps history shared with the web app)
3. **Get Dictionary Value** - Get value for key `reply` from **Contents of URL**.
4. **Speak Text** - Text = the dictionary value from step 3. Jarvis now talks back.
5. **Get Dictionary Value** - key `action` from **Contents of URL** → this becomes the "Action"
   magic variable used below.
6. **Get Dictionary Value** - key `params` from **Contents of URL** → this becomes "Params",
   used in the branches below (Shortcuts lets you drill into a dictionary variable's own keys,
   e.g. tap **Params** → it offers `hour`, `minute`, `seconds`, `label`, `title`, `body`, `url`).
7. Add an **If** action on **Action**, and build one branch per action type you care about
   (Shortcuts' fuzzy search makes every action below easy to find by typing its name):

   - **Action is `set_alarm`**
     - **Date** action → enable only the "Hour" and "Minute" fields → set Hour = `Params.hour`,
       Minute = `Params.minute`.
     - **Set Alarm** → Time = the **Date** from above, Label = `Params.label`.
   - **Action is `set_timer`**
     - **Start Timer** → Duration = `Params.seconds` (seconds), Label = `Params.label`.
   - **Action is `create_note`**
     - **Create Note** → Body = `Params.title` + newline + `Params.body` (this writes into the
       real Notes app - not the same as Jarvis's own `create_note` tool, which stores in its own
       memory for `list_notes`/`recall`).
   - **Action is `open_url`**
     - **Open URLs** → URL = `Params.url`.
   - **Action is `open_app` or `open_settings`**
     - These need one small `If`/`Else If` per target, since Shortcuts picks the destination app
       or Settings pane at build time, not from a runtime string. Start with the handful you'll
       actually use:
       - Target is `wifi` → **Show Settings** (or **Open Settings**, exact name varies by iOS
         version) → choose **Wi-Fi**.
       - Target is `bluetooth` → **Show Settings** → **Bluetooth**.
       - Target is `safari` → **Open App** → Safari.
       - Target is `camera` → **Open App** → Camera.
       - Target is `notes` → **Open App** → Notes.
       - Otherwise → **Open App** → Settings (generic fallback).
       - Add more branches any time you want Jarvis to reach another app/pane - the Worker side
         needs no changes, since `device_action` targets are already freeform strings (see
         `src/tools/specs.ts`).

8. Turn on **Add to Siri** (top toolbar → the "i" icon → Add to Siri) and record a phrase like
   "Jarvis" or "Hey Jarvis". Optionally add the shortcut to your Home Screen, or bind it to the
   Action Button (Settings → Action Button → Shortcut → Jarvis) on iPhone 15 Pro/16/17 Pro.

## Handoff from the web app

The PWA (`public/actions.js`) opens `shortcuts://run-shortcut?name=Jarvis&text=<message>` for
anything it can't do directly in Safari (Settings panes, alarms, timers). Since **Dictate Text**
only listens when there's no shortcut input, add one more branch at the very top of the
shortcut, before step 1, if you want typed handoffs to skip dictation:

- **If** "Shortcut Input" **has any value** → set "UserMessage" = Shortcut Input.
- **Otherwise** → **Dictate Text** → set "UserMessage" = Dictated Text.

Then use **UserMessage** (instead of **Dictated Text** directly) in step 2's request body.

## Known limitations

- Exact action names in the Shortcuts UI (e.g. "Show Settings" vs "Open Settings") have shifted
  across iOS releases - use the in-app search, it's forgiving.
- `open_app`/`open_settings` targets are effectively a fixed list you maintain in the shortcut's
  If/Else ladder, not truly dynamic - this is an iOS Shortcuts constraint, not a Jarvis one.
- Shortcuts automations can react to a time of day, but Jarvis's server-created reminders
  (`create_reminder` tool) do not currently push a notification at their `due_at` time - see
  CLAUDE.md "Known limitations" for the reasoning and the Web Push plan to fix it.
