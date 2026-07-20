import type { AssistantTool } from "./index";

interface Note {
  text: string;
  createdAt: number;
}

// Notes are stored per session in KV. This demonstrates stateful tools; a
// production app with real accounts would key by user ID instead.
const notesKey = (sessionId: string) => `notes:${sessionId}`;
const MAX_NOTES = 50;

export const saveNoteTool: AssistantTool = {
  definition: {
    name: "save_note",
    description:
      "Save a short note for the user. Call this when the user asks you to " +
      'remember something, take a note, or says things like "note that..." or ' +
      '"remind me later that...".',
    input_schema: {
      type: "object",
      properties: {
        text: { type: "string", description: "The note content to save." },
      },
      required: ["text"],
    },
  },
  async execute(input, ctx) {
    const text = String(input.text ?? "").trim().slice(0, 500);
    if (!text) return "Error: empty note.";

    const key = notesKey(ctx.sessionId);
    const notes: Note[] = JSON.parse((await ctx.env.ASSISTANT_KV.get(key)) ?? "[]");
    notes.push({ text, createdAt: Date.now() });
    await ctx.env.ASSISTANT_KV.put(key, JSON.stringify(notes.slice(-MAX_NOTES)));
    return `Note saved: "${text}". The user now has ${notes.length} note(s).`;
  },
};

export const listNotesTool: AssistantTool = {
  definition: {
    name: "list_notes",
    description:
      "List the notes previously saved for this user. Call this when the user " +
      "asks what their notes are or what you remembered for them.",
    input_schema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  async execute(_input, ctx) {
    const notes: Note[] = JSON.parse(
      (await ctx.env.ASSISTANT_KV.get(notesKey(ctx.sessionId))) ?? "[]",
    );
    if (notes.length === 0) return "The user has no saved notes.";
    return notes
      .map((n, i) => `${i + 1}. ${n.text} (saved ${new Date(n.createdAt).toISOString()})`)
      .join("\n");
  },
};
