import type { AssistantTool } from "./index";

export const datetimeTool: AssistantTool = {
  definition: {
    name: "get_current_datetime",
    description:
      "Get the current date and time. Call this whenever the user asks about " +
      "the current date, day of the week, or time, or when an answer depends on " +
      "knowing today's date.",
    input_schema: {
      type: "object",
      properties: {
        timezone: {
          type: "string",
          description:
            'IANA timezone like "America/New_York" or "Europe/London". Defaults to UTC.',
        },
      },
      required: [],
    },
  },
  async execute(input) {
    const timezone = typeof input.timezone === "string" ? input.timezone : "UTC";
    try {
      const formatted = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        dateStyle: "full",
        timeStyle: "short",
      }).format(new Date());
      return `Current date and time in ${timezone}: ${formatted}`;
    } catch {
      return `Unknown timezone "${timezone}". Current UTC time: ${new Date().toUTCString()}`;
    }
  },
};
