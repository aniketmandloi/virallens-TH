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

async function answer(request: IncomingMessage) {
  if (request.url !== "/v1/embeddings") return null;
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

const { port } = new URL(process.env.LLM_BASE_URL ?? "");

createServer(async (request, response) => {
  const body = await answer(request);
  response.writeHead(body ? 200 : 404, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}).listen(Number(port));
