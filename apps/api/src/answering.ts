import { checkCitations, toCitations } from "./citations.ts";
import { logger } from "./logging.ts";
import { completeChat, embedTexts } from "./models.ts";
import { buildAnswerPrompt } from "./prompt.ts";
import { fuseRankings } from "./ranking.ts";
import { findMatchingPassages, findSimilarPassages } from "./store/chunks.ts";
import type { Reply } from "./store/threads.ts";

const maxPassagesSent = 8;
const maxPassagesShown = 3;

export async function answerQuestion(
  userId: string,
  question: string,
): Promise<Reply> {
  const startedAt = performance.now();
  const [embedding] = await embedTexts([question]);
  const [similar, matching] = await Promise.all([
    findSimilarPassages(userId, embedding),
    findMatchingPassages(userId, question),
  ]);
  const passages = fuseRankings([
    similar.map(({ passage }) => passage),
    matching,
  ]).slice(0, maxPassagesSent);

  const minSimilarity = Number(process.env.RETRIEVAL_MIN_SCORE);
  const isOffTopic =
    matching.length === 0 &&
    similar.every(({ similarity }) => similarity < minSimilarity);
  const answer = isOffTopic
    ? undefined
    : checkCitations(
        await completeChat(
          process.env.MODEL_ANSWER ?? "",
          buildAnswerPrompt(question, passages),
        ),
        passages,
      );

  logger.info(
    {
      bestSimilarity: similar.at(0)?.similarity,
      textMatches: matching.length,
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
