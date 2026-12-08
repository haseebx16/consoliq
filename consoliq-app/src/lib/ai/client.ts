import "server-only";
import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";

export function hasLlm() {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

/** Calls the configured LLM. Throws if no API key is set. */
export async function llmText(system: string, prompt: string) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error("OPENAI_API_KEY is not set");

  const openai = createOpenAI({ apiKey: key });
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  const { text } = await generateText({
    model: openai(model),
    system,
    prompt,
    temperature: 0.2,
  });
  return text;
}

export function extractJson<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = (fenced?.[1] ?? text).trim();
  const start = raw.indexOf("{");
  const startArr = raw.indexOf("[");
  const i =
    start === -1 ? startArr : startArr === -1 ? start : Math.min(start, startArr);
  if (i < 0) throw new Error("Model did not return JSON");
  const endObj = raw.lastIndexOf("}");
  const endArr = raw.lastIndexOf("]");
  const end = Math.max(endObj, endArr);
  return JSON.parse(raw.slice(i, end + 1)) as T;
}
