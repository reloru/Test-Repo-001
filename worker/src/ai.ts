import Anthropic from "@anthropic-ai/sdk";
import type { Env, StoredMessage } from "./types";
import { getToolDefinitions, executeTool, type ToolContext } from "./tools/index";

const SYSTEM_PROMPT = `You are a friendly voice assistant running on the user's phone.
Your replies are read aloud by text-to-speech, so:
- Keep answers short and conversational — usually one to three sentences.
- Use plain spoken language. No markdown, no bullet lists, no code blocks, no URLs.
- Say numbers and units the way a person would say them out loud.
When the answer depends on live information (weather, current time) or on the
user's saved notes, use the available tools rather than guessing.
If you cannot help with something, say so briefly and suggest what you can do.`;

// Voice replies are deliberately short; 2048 tokens is generous headroom for a
// spoken answer while keeping latency down.
const MAX_TOKENS = 2048;
const MAX_TOOL_ITERATIONS = 5;

export interface AssistantResult {
  reply: string;
  toolsUsed: string[];
}

/**
 * Runs one assistant turn: prior conversation + new user message -> reply.
 * Handles the Claude tool-use loop (request -> execute tools -> feed results
 * back) until Claude produces a final text answer.
 */
export async function runAssistantTurn(
  env: Env,
  history: StoredMessage[],
  userMessage: string,
  toolCtx: ToolContext,
): Promise<AssistantResult> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const tools = getToolDefinitions();
  const toolsUsed: string[] = [];

  const messages: Anthropic.MessageParam[] = [
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user" as const, content: userMessage },
  ];

  let response = await client.messages.create({
    model: env.CLAUDE_MODEL,
    max_tokens: MAX_TOKENS,
    system: SYSTEM_PROMPT,
    tools,
    messages,
  });

  let iterations = 0;
  while (response.stop_reason === "tool_use" && iterations < MAX_TOOL_ITERATIONS) {
    iterations++;

    const toolUseBlocks = response.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
    );

    messages.push({ role: "assistant", content: response.content });

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of toolUseBlocks) {
      toolsUsed.push(block.name);
      const { result, isError } = await executeTool(
        block.name,
        block.input as Record<string, unknown>,
        toolCtx,
      );
      toolResults.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: result,
        is_error: isError,
      });
    }

    messages.push({ role: "user", content: toolResults });

    response = await client.messages.create({
      model: env.CLAUDE_MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      tools,
      messages,
    });
  }

  if (response.stop_reason === "refusal") {
    return {
      reply: "Sorry, I can't help with that request.",
      toolsUsed,
    };
  }

  const reply = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join(" ")
    .trim();

  return {
    reply: reply || "Sorry, I didn't come up with an answer. Could you rephrase that?",
    toolsUsed,
  };
}
