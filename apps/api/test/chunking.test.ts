import { expect, test } from "vitest";
import { chunkSections } from "../src/chunking.ts";

function section(text: string, heading: string | null = null) {
  return { pageIndex: 3, pageLabel: "iii", heading, text };
}

test("a long section becomes chunks of 400 tokens that overlap by 50", () => {
  const words = Array.from({ length: 1000 }, (_, i) =>
    String.fromCharCode(97 + (i % 26), 97 + (Math.floor(i / 26) % 26)),
  );

  const chunks = chunkSections([section(words.join(" "), "Leave")]);

  expect(chunks.map(({ text }) => text.split(" "))).toEqual([
    words.slice(0, 400),
    words.slice(350, 750),
    words.slice(700, 1000),
  ]);
  expect(chunks[1]).toMatchObject({
    pageIndex: 3,
    pageLabel: "iii",
    heading: "Leave",
  });
});

test("a chunk never spans two sections", () => {
  const chunks = chunkSections([section("first"), section("second")]);

  expect(chunks.map(({ text }) => text)).toEqual(["first", "second"]);
});

test("a table row is never split", () => {
  const rows = Array.from(
    { length: 60 },
    (_, i) => `Revenue ${i} | 12,345 | 67,890 | 24,680`,
  );

  const chunks = chunkSections([section(rows.join("\n"))]);

  expect(chunks.length).toBeGreaterThan(1);
  for (const line of chunks.flatMap(({ text }) => text.split("\n"))) {
    expect(rows).toContain(line);
  }
});
