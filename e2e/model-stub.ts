import { createHash } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { text as readText } from "node:stream/consumers";

const dimensions = 768;

// Texts that share words point the same way, so a question finds the passages with its words.
function embed(text: string) {
  const embedding = new Array<number>(dimensions).fill(0);
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    const hash = createHash("sha256").update(word).digest().readUInt32BE();
    embedding[hash % dimensions] += 1;
  }
  const length = Math.hypot(...embedding) || 1;
  return embedding.map((value) => value / length);
}

function findWords(text: string) {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu));
}

function findPassages(prompt: string) {
  return [
    ...prompt.matchAll(/<passage number="(\d+)">\n(.*?)\n<\/passage>/gs),
  ].map(([, number, passage]) => ({
    number,
    passage,
    text: passage.split("\n\n").slice(1).join("\n\n"),
  }));
}

// Quotes three excerpts, and makes three questions from the passages' first words.
function describeDocument(prompt: string) {
  const passages = findPassages(prompt);
  const sentences = [0, 1, 2].map((index) => {
    const { number, text } = passages[index % passages.length];
    return `${text.replace(/[.!?]+$/, "")} [${number}].`;
  });
  const questions = [1, 2, 3].map((part) => {
    const { text } = passages[part % passages.length];
    return `Part ${part}: ${text.split(/\s+/).slice(0, 6).join(" ")}?`;
  });
  return ["OVERVIEW:", ...sentences, "QUESTIONS:", ...questions].join("\n");
}

// Quotes the passage that shares the most words with the question.
function reply(prompt: string) {
  const question = findWords(prompt.split("\n\nQuestion: ").at(-1) ?? "");
  const [best] = findPassages(prompt)
    .map(({ number, passage, text }) => ({
      number,
      text,
      sharedWords: [...findWords(passage)].filter((word) => question.has(word))
        .length,
    }))
    .sort((a, b) => b.sharedWords - a.sharedWords);
  return best?.sharedWords ? `${best.text} [${best.number}]` : "NOT_FOUND";
}

// Adds the previous question's words, which a follow-up such as "and is that all?" leaves out.
function rewrite(prompt: string) {
  const [conversation, question] = prompt.split("\n\nLast question: ");
  const previous = [...conversation.matchAll(/^User: (.*)$/gm)].at(-1)?.[1];
  return /^and\b/i.test(question) ? `${question} ${previous}` : question;
}

async function answer(request: IncomingMessage) {
  if (request.url === "/v1/embeddings") {
    const { input }: { input: string[] } = JSON.parse(await readText(request));
    return {
      object: "list",
      data: input.map((text, index) => ({
        object: "embedding",
        index,
        embedding: embed(text),
      })),
    };
  }
  if (request.url === "/v1/chat/completions") {
    const {
      model,
      messages,
    }: { model: string; messages: { content: string }[] } = JSON.parse(
      await readText(request),
    );
    const prompt = messages.at(-1)?.content ?? "";
    return {
      object: "chat.completion",
      choices: [
        {
          index: 0,
          finish_reason: "stop",
          message: {
            role: "assistant",
            content:
              model === process.env.MODEL_REWRITE
                ? rewrite(prompt)
                : messages[0]?.content.includes("OVERVIEW:")
                  ? describeDocument(prompt)
                  : reply(prompt),
          },
        },
      ],
    };
  }
  return null;
}

const { port } = new URL(process.env.LLM_BASE_URL ?? "");

createServer(async (request, response) => {
  const body = await answer(request);
  response.writeHead(body ? 200 : 404, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}).listen(Number(port));
