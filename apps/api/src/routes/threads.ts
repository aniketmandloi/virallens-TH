import { Router, type RequestHandler } from "express";
import { answerQuestion, maxQuestionLength } from "../answering.ts";
import {
  createThread,
  deleteThread,
  extendThread,
  findThread,
  listMessages,
  listThreads,
} from "../store/threads.ts";
import { requireUuid } from "./uuid.ts";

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

threads.get("/", async (_req, res) => {
  res.json({ threads: await listThreads(res.locals.userId) });
});

threads.post("/", requireQuestion, async (_req, res) => {
  const { userId, question } = res.locals;
  const reply = await answerQuestion(userId, question, []);
  res.status(201).json(await createThread(userId, question, reply));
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
        await listMessages(userId, thread.id),
      ),
    ));
  if (!messages) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(201).json({ ...thread, messages });
});
