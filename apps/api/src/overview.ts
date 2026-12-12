import { checkCitations } from "./citations.ts";
import { logger } from "./logging.ts";
import { completeChat, DailyLimitError } from "./models.ts";
import { buildOverviewPrompt } from "./prompt.ts";
import { findOverviewPassages, type Passage } from "./store/chunks.ts";
import { saveOverview, saveOverviewFailure } from "./store/documents.ts";

// Enough to describe a document for about the cost of one answer.
const maxPassagesSent = 10;
const questionCount = 3;
const sentenceSegmenter = new Intl.Segmenter("en", { granularity: "sentence" });

export const overviewFailureReason = "The overview could not be written.";

// Undefined unless the reply has three to five sentences, valid citations and three questions.
export function parseOverview(reply: string, passages: Passage[]) {
  const [overview, questionLines] = reply.split(/^\W*questions\W*$/im);
  const questions = questionLines
    ?.split("\n")
    .map((line) =>
      line
        .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
        .replace(/\s*\[\d+\]/g, "")
        .trim(),
    )
    .filter((line) => line.endsWith("?"))
    .slice(0, questionCount);
  const checked = checkCitations(
    overview.replace(/^[\s*#]*overview[\s*:]*/i, "").trim(),
    passages,
  );
  if (!checked || questions?.length !== questionCount) return undefined;

  const prose = checked.text.replace(/\[\d+\]/g, "");
  const sentences = [...sentenceSegmenter.segment(prose)].filter(
    ({ segment }) => /[\p{L}\p{N}]/u.test(segment),
  );
  if (sentences.length < 3 || sentences.length > 5) return undefined;

  return { ...checked, questions };
}

// Saves the overview with its questions, or why there is none. False when the version isn't a
// current one that still needs an overview.
export async function writeOverview(userId: string, versionId: string) {
  const startedAt = performance.now();
  const passages = await findOverviewPassages(
    userId,
    versionId,
    maxPassagesSent,
  );
  if (passages.length === 0) return false;

  try {
    const overview = parseOverview(
      await completeChat(
        process.env.MODEL_ANSWER ?? "",
        buildOverviewPrompt(passages),
      ),
      passages,
    );
    if (overview) await saveOverview(userId, versionId, overview);
    else await saveOverviewFailure(userId, versionId, overviewFailureReason);
    logger.info(
      {
        versionId,
        passages: passages.length,
        citations: overview?.citations.length ?? 0,
        durationMs: Math.round(performance.now() - startedAt),
      },
      overview ? "overview written" : "overview failed its checks",
    );
  } catch (error) {
    const isDailyLimit = error instanceof DailyLimitError;
    if (!isDailyLimit) {
      const stack = error instanceof Error ? error.stack : undefined;
      logger.error({ versionId, stack }, "overview not written");
    }
    await saveOverviewFailure(
      userId,
      versionId,
      isDailyLimit ? error.message : overviewFailureReason,
    );
  }
  return true;
}
