import { expect, test } from "vitest";
import { fuseRankings } from "../src/ranking.ts";
import { makePassage } from "./passages.ts";

test("a passage both searches found outranks one that only topped a search", () => {
  const [a, b, c, d] = ["a", "b", "c", "d"].map((chunkId) =>
    makePassage({ chunkId }),
  );

  const fused = fuseRankings([
    [a, b, c],
    [d, b],
  ]);

  expect(fused.map(({ chunkId }) => chunkId)).toEqual(["b", "a", "d", "c"]);
});
