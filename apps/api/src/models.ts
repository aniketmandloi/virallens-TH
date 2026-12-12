import { OpenAI } from "openai";

const client = new OpenAI({
  baseURL: process.env.LLM_BASE_URL,
  apiKey: process.env.LLM_API_KEY,
});

const maxTextsPerBatch = 100;
const maxReplyTokens = 1024;

export type ChatMessage = { role: "system" | "user"; content: string };

// Its message is shown to the user.
export class DailyLimitError extends Error {
  constructor() {
    super(
      "The free AI allowance for today is used up. It resets at 00:00 UTC.",
    );
  }
}

function toDailyLimitError(error: unknown) {
  return error instanceof OpenAI.APIError &&
    error.status === 429 &&
    error.message.includes("daily free allocation")
    ? new DailyLimitError()
    : error;
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const embeddings: number[][] = [];
  for (let start = 0; start < texts.length; start += maxTextsPerBatch) {
    const response = await client.embeddings
      .create({
        model: process.env.EMBEDDING_MODEL ?? "",
        input: texts.slice(start, start + maxTextsPerBatch),
        encoding_format: "float",
      })
      .catch((error: unknown) => {
        throw toDailyLimitError(error);
      });
    embeddings.push(...response.data.map(({ embedding }) => embedding));
  }
  return embeddings;
}

export async function completeChat(model: string, messages: ChatMessage[]) {
  const response = await client.chat.completions
    .create({ model, messages, temperature: 0, max_tokens: maxReplyTokens })
    .catch((error: unknown) => {
      throw toDailyLimitError(error);
    });
  return response.choices[0].message.content ?? "";
}
