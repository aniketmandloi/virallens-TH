import { expect, test } from "vitest";
import { checkCitations, toCitations } from "../src/citations.ts";
import { makePassage } from "./passages.ts";

const passages = ["a", "b", "c", "d"].map((chunkId) =>
  makePassage({ chunkId }),
);

test.each([
  ["Leave is 25 days [1].", "Leave is 25 days [1].", ["a"]],
  ["One [3]. Two [1]. Again [3].", "One [1]. Two [2]. Again [1].", ["c", "a"]],
  ["Both [1][2].", "Both [1][2].", ["a", "b"]],
  ["Both [1, 2].", "Both [1][2].", ["a", "b"]],
  ["All [2-4].", "All [1][2][3].", ["b", "c", "d"]],
])("%s cites its passages", (reply, text, chunkIds) => {
  const answer = checkCitations(reply, passages);

  expect(answer?.text).toBe(text);
  expect(answer?.citations.map(({ chunkId }) => chunkId)).toEqual(chunkIds);
  expect(answer?.citations.map(({ marker }) => marker)).toEqual(
    chunkIds.map((_, index) => index + 1),
  );
});

test.each([
  "Leave is 25 days.",
  "Leave is 25 days [5].",
  "Leave is 25 days [0].",
  "Leave is 25 days [1][5].",
  "Leave is 25 days [1-999999999].",
  "NOT_FOUND",
  "The passages don't say, so NOT_FOUND [1].",
  "",
])("%j is not an answer", (reply) => {
  expect(checkCitations(reply, passages)).toBeUndefined();
});

test("a snippet is the passage cut at a word near 300 characters", () => {
  const long = "twelve words ".repeat(40).trim();

  const [short, cut] = toCitations([
    makePassage(),
    makePassage({ text: long }),
  ]);

  expect(short).toMatchObject({ text: "20 days", snippet: "20 days" });
  expect(cut.text).toBe(long);
  expect(cut.snippet).toMatch(/ (twelve|words)…$/);
  expect(cut.snippet.length).toBeGreaterThan(280);
  expect(cut.snippet.length).toBeLessThanOrEqual(301);
});
