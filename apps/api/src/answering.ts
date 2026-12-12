import { checkCitations, toCitations } from "./citations.ts";
import { logger } from "./logging.ts";
import { completeChat, embedTexts } from "./models.ts";
import { fitPassages, selectPassages } from "./passages.ts";
import { buildAnswerPrompt, buildRewritePrompt } from "./prompt.ts";
import { fuseRankings } from "./ranking.ts";
import {
  findMatchingPassages,
  findPageTexts,
  findSimilarPassages,
  type DocumentFilter,
  type Passage,
} from "./store/chunks.ts";
import type { Message, Reply } from "./store/threads.ts";

export const maxQuestionLength = 2000;
const messagesPerTurn = 2;
const maxEarlierTurns = 3;
const maxPassagesShown = 3;

// Turns a follow-up such as "and the year before?" into a question that can be searched for.
async function makeStandalone(question: string, earlierMessages: Message[]) {
  const recentMessages = earlierMessages
    .slice(-maxEarlierTurns * messagesPerTurn)
    .filter(({ status }) => status !== "removed");
  if (recentMessages.length === 0) return question;

  const reply = await completeChat(
    process.env.MODEL_REWRITE ?? "",
    buildRewritePrompt(question, recentMessages),
  );
  // Full-text search would look for a question in quotes as one exact phrase.
  const rewritten = reply.trim().replace(/^"(.*)"$/s, "$1");
  return rewritten && rewritten.length <= maxQuestionLength
    ? rewritten
    : question;
}

async function askModel(userId: string, question: string, ranked: Passage[]) {
  const selected = selectPassages(ranked);
  const pages = await findPageTexts(
    userId,
    selected
      .filter(({ pageIndex }) => pageIndex !== null)
      .map(({ chunkId }) => chunkId),
  );
  const fitted = fitPassages(
    selected,
    new Map(pages.map(({ chunkId, text }) => [chunkId, text])),
  );
  const reply = await completeChat(
    process.env.MODEL_ANSWER ?? "",
    buildAnswerPrompt(question, fitted),
  );
  return checkCitations(reply, fitted);
}

export async function answerQuestion(
  userId: string,
  askedQuestion: string,
  documentFilter: DocumentFilter,
  earlierMessages: Message[],
): Promise<Reply> {
  const startedAt = performance.now();
  const question = await makeStandalone(askedQuestion, earlierMessages);
  const [embedding] = await embedTexts([question]);
  const [similar, matching] = await Promise.all([
    findSimilarPassages(userId, embedding, documentFilter),
    findMatchingPassages(userId, question, documentFilter),
  ]);
  const passages = fuseRankings([
    similar.map(({ passage }) => passage),
    matching,
  ]);

  const minSimilarity = Number(process.env.RETRIEVAL_MIN_SCORE);
  const isOffTopic =
    matching.length === 0 &&
    similar.every(({ similarity }) => similarity < minSimilarity);
  const answer = isOffTopic
    ? undefined
    : await askModel(userId, question, passages);

  logger.info(
    {
      bestSimilarity: similar.at(0)?.similarity,
      textMatches: matching.length,
      earlierMessages: earlierMessages.length,
      askedModel: !isOffTopic,
      citations: answer?.citations.length ?? 0,
      durationMs: Math.round(performance.now() - startedAt),
    },
    "question answered",
  );
  return answer
    ? { status: "answer", ...answer }
    : {
        status: "refusal",
        text: "I couldn't find this in your documents.",
        citations: toCitations(passages.slice(0, maxPassagesShown)),
      };
}
