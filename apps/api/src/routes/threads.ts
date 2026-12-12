import { Router, type RequestHandler } from "express";
import { answerQuestion, maxQuestionLength } from "../answering.ts";
import { ownsDocuments } from "../store/documents.ts";
import {
  createThread,
  deleteThread,
  extendThread,
  findThread,
  listMessages,
  listThreads,
} from "../store/threads.ts";
import { isUuid, requireUuid } from "./uuid.ts";

export const threads = Router();

threads.param("id", requireUuid);

const requireQuestion: RequestHandler = (req, res, next) => {
  const question: unknown = req.body?.question;
  if (
    typeof question !== "string" ||
    !question.trim() ||
    question.length > maxQuestionLength
  ) {
    res.status(400).json({
      error: `A question must be 1 to ${maxQuestionLength} characters long.`,
    });
    return;
  }
  res.locals.question = question.trim();
  next();
};

const requireOwnDocuments: RequestHandler = async (req, res, next) => {
  const documentIds: unknown = req.body.documentIds;
  if (documentIds === undefined) {
    res.locals.documentFilter = null;
    next();
    return;
  }
  if (!Array.isArray(documentIds) || documentIds.length === 0) {
    res.status(400).json({ error: "Choose at least one document." });
    return;
  }
  if (
    !documentIds.every(isUuid) ||
    !(await ownsDocuments(res.locals.userId, documentIds))
  ) {
    res.status(404).json({ error: "A chosen document no longer exists." });
    return;
  }
  res.locals.documentFilter = documentIds;
  next();
};

threads.get("/", async (_req, res) => {
  res.json({ threads: await listThreads(res.locals.userId) });
});

threads.post("/", requireQuestion, requireOwnDocuments, async (_req, res) => {
  const { userId, question, documentFilter } = res.locals;
  const reply = await answerQuestion(userId, question, documentFilter, []);
  res
    .status(201)
    .json(await createThread(userId, question, documentFilter, reply));
});

threads.get("/:id", async (req, res) => {
  const { userId } = res.locals;
  const thread = await findThread(userId, req.params.id);
  if (!thread) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json({ ...thread, messages: await listMessages(userId, thread.id) });
});

threads.delete("/:id", async (req, res) => {
  if (!(await deleteThread(res.locals.userId, req.params.id))) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(204).end();
});

threads.post("/:id/messages", requireQuestion, async (req, res) => {
  const { userId, question } = res.locals;
  const thread = await findThread(userId, req.params.id);
  const messages =
    thread &&
    (await extendThread(
      userId,
      thread.id,
      question,
      await answerQuestion(
        userId,
        question,
        thread.documentFilter,
        await listMessages(userId, thread.id),
      ),
    ));
  if (!messages) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(201).json({ ...thread, messages });
});
