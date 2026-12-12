import { expect, test } from "vitest";
import { fitPassages, selectPassages } from "../src/passages.ts";
import { makePassage } from "./passages.ts";

function words(count: number) {
  return Array(count).fill("word").join(" ");
}

test("a page keeps its best chunk's rank, and chunks without a page are all kept", () => {
  const ranked = [
    makePassage({ chunkId: "a", versionId: "report", pageIndex: 2 }),
    makePassage({ chunkId: "b" }),
    makePassage({ chunkId: "c", versionId: "report", pageIndex: 2 }),
    makePassage({ chunkId: "d" }),
    makePassage({ chunkId: "e", versionId: "other", pageIndex: 2 }),
  ];

  expect(selectPassages(ranked).map(({ chunkId }) => chunkId)).toEqual([
    "a",
    "b",
    "d",
    "e",
  ]);
});

test("a page that doesn't fit is replaced by its chunk, and the first chunk that doesn't fit ends the list", () => {
  const chunk = words(400);
  const ranked = ["a", "b", "c", "d", "e"].map((chunkId) =>
    makePassage({ chunkId, text: chunkId === "e" ? words(10) : chunk }),
  );
  const pageTexts = new Map([
    ["a", words(3000)],
    ["b", words(3000)],
    ["c", words(2000)],
  ]);

  const sent = fitPassages(ranked, pageTexts);

  expect(sent.map(({ chunkId, text }) => [chunkId, text])).toEqual([
    ["a", words(3000)],
    ["b", chunk],
    ["c", words(2000)],
  ]);
});

test("the first chunk is still sent when one table row exceeds the budget", () => {
  const wide = makePassage({ text: words(6000) });
  const short = makePassage();

  expect(fitPassages([wide, short], new Map())).toEqual([wide]);
});

test("at most eight passages are selected", () => {
  const ranked = Array.from({ length: 9 }, (_, index) =>
    makePassage({ chunkId: String(index) }),
  );

  expect(selectPassages(ranked)).toEqual(ranked.slice(0, 8));
});
