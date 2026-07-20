/**
 * Executes DeviceAction objects returned by the assistant on whatever platform the PWA is
 * running on. The Worker can never touch the phone directly - this is the client-side half of
 * that bridge. See CLAUDE.md "Device actions" for the full design and per-platform limitations.
 *
 * - Android (Chrome / the WebView wrapper app): real `intent://` URLs cover most of this well.
 * - iOS Safari: heavily sandboxed - only a handful of Apple's own apps have public URL schemes,
 *   and Settings/alarms are not reachable from a web page at all. Anything unsupported here
 *   falls back to a "Run in Shortcuts" handoff, which has real native access. See
 *   docs/ios-shortcuts.md.
 * - Desktop: best-effort only (open_url works, everything else just shows a note).
 */

const Platform = {
  isAndroid: /Android/i.test(navigator.userAgent),
  isIOS: /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
  // Set to true by the Android WebView wrapper app via a JS interface (see android/ app).
  hasNativeBridge: typeof window.JarvisNative !== "undefined",
};

const ANDROID_SETTINGS_ACTIONS = {
  wifi: "android.settings.WIFI_SETTINGS",
  bluetooth: "android.settings.BLUETOOTH_SETTINGS",
  notifications: "android.settings.APP_NOTIFICATION_SETTINGS",
  display: "android.settings.DISPLAY_SETTINGS",
  battery: "android.settings.BATTERY_SAVER_SETTINGS",
  location: "android.settings.LOCATION_SOURCE_SETTINGS",
  sound: "android.settings.SOUND_SETTINGS",
  apps: "android.settings.APPLICATION_SETTINGS",
  general: "android.settings.SETTINGS",
  security: "android.settings.SECURITY_SETTINGS",
  date: "android.settings.DATE_SETTINGS",
  accessibility: "android.settings.ACCESSIBILITY_SETTINGS",
};

const ANDROID_OPEN_APP = {
  camera: 'intent://#Intent;action=android.media.action.IMAGE_CAPTURE;end',
  maps: "geo:0,0?q=",
  calendar: "content://com.android.calendar/time/",
  clock: 'intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;component=com.android.deskclock/.DeskClock;end',
  browser: "https://",
  phone: "tel:",
  email: "mailto:",
  contacts: 'intent://#Intent;action=android.intent.action.VIEW;type=vnd.android.cursor.dir/contact;end',
};

const IOS_OPEN_APP = {
  notes: "mobilenotes://",
  maps: "maps://",
  calendar: "calshow://",
  reminders: "x-apple-reminderkit://",
  camera: "camera://",
  phone: "tel:",
  email: "mailto:",
  shortcuts: "shortcuts://",
  settings: "app-settings:",
  facetime: "facetime://",
  music: "music://",
};

function buildAndroidIntentUrl(action, extras = {}, opts = {}) {
  const parts = [`action=${action}`];
  if (opts.category) parts.push(`category=${opts.category}`);
  if (opts.package) parts.push(`package=${opts.package}`);
  if (opts.component) parts.push(`component=${opts.component}`);
  for (const [key, value] of Object.entries(extras.string ?? {})) {
    parts.push(`S.${key}=${encodeURIComponent(value)}`);
  }
  for (const [key, value] of Object.entries(extras.int ?? {})) {
    parts.push(`i.${key}=${value}`);
  }
  for (const [key, value] of Object.entries(extras.bool ?? {})) {
    parts.push(`b.${key}=${value}`);
  }
  parts.push("end");
  return `intent://#Intent;${parts.join(";")}`;
}

function tryNavigate(url) {
  try {
    window.location.href = url;
    return true;
  } catch {
    return false;
  }
}

/** Returns a short, user-facing status string describing what happened. */
function runDeviceAction(action) {
  if (Platform.hasNativeBridge) {
    // The Android WebView wrapper app can execute intents natively and more reliably than
    // location.href intent:// hacks - hand off to it when present.
    window.JarvisNative.runAction(JSON.stringify(action));
    return `Sent to the Jarvis app: ${action.type}`;
  }

  if (Platform.isAndroid) return runAndroidWebAction(action);
  if (Platform.isIOS) return runIOSWebAction(action);

  if (action.type === "open_url" && action.params?.url) {
    window.open(action.params.url, "_blank");
    return "Opened link.";
  }
  return "This action needs a phone (Android or iOS) - nothing to do on desktop.";
}

function runAndroidWebAction(action) {
  switch (action.type) {
    case "open_settings": {
      const intentAction = ANDROID_SETTINGS_ACTIONS[action.target] ?? ANDROID_SETTINGS_ACTIONS.general;
      tryNavigate(buildAndroidIntentUrl(intentAction));
      return `Opening ${action.target ?? "Settings"}…`;
    }
    case "open_app": {
      const target = ANDROID_OPEN_APP[action.target];
      if (target) tryNavigate(target);
      else return `Don't know how to open "${action.target}" yet.`;
      return `Opening ${action.target}…`;
    }
    case "set_alarm": {
      const p = action.params ?? {};
      const url = buildAndroidIntentUrl("android.intent.action.SET_ALARM", {
        int: { "android.intent.extra.alarm.HOUR": p.hour ?? 8, "android.intent.extra.alarm.MINUTES": p.minute ?? 0 },
        string: p.label ? { "android.intent.extra.alarm.MESSAGE": p.label } : {},
        bool: { "android.intent.extra.alarm.SKIP_UI": true },
      });
      tryNavigate(url);
      return `Setting alarm for ${String(p.hour ?? 8).padStart(2, "0")}:${String(p.minute ?? 0).padStart(2, "0")}…`;
    }
    case "set_timer": {
      const p = action.params ?? {};
      const url = buildAndroidIntentUrl("android.intent.action.SET_TIMER", {
        int: { "android.intent.extra.timer.LENGTH": p.seconds ?? 60 },
        string: p.label ? { "android.intent.extra.timer.MESSAGE": p.label } : {},
        bool: { "android.intent.extra.timer.SKIP_UI": true },
      });
      tryNavigate(url);
      return `Setting a ${p.seconds ?? 60}s timer…`;
    }
    case "create_note": {
      const p = action.params ?? {};
      const url = buildAndroidIntentUrl("android.intent.action.SEND", {
        string: { "android.intent.extra.TEXT": p.body ?? "", "android.intent.extra.SUBJECT": p.title ?? "" },
      }, {}) + ";type=text/plain;";
      tryNavigate(url.replace(";end", ";type=text/plain;end"));
      return "Opening share sheet - pick your notes app.";
    }
    case "open_url":
      if (action.params?.url) window.open(action.params.url, "_blank");
      return "Opened link.";
    default:
      return `Unsupported action: ${action.type}`;
  }
}

function runIOSWebAction(action) {
  // Only a few things are reachable directly from Safari on iOS. Everything else routes
  // through the Jarvis Shortcut, which has real system access. See docs/ios-shortcuts.md.
  if (action.type === "open_app" && IOS_OPEN_APP[action.target]) {
    tryNavigate(IOS_OPEN_APP[action.target]);
    return `Opening ${action.target}…`;
  }
  if (action.type === "open_url" && action.params?.url) {
    window.open(action.params.url, "_blank");
    return "Opened link.";
  }
  return "shortcut-required";
}

function iosShortcutHandoffUrl(originalMessage) {
  const params = new URLSearchParams({ name: "Jarvis", text: originalMessage ?? "" });
  return `shortcuts://run-shortcut?${params.toString()}`;
}

window.JarvisActions = { Platform, runDeviceAction, iosShortcutHandoffUrl };
