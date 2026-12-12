import { expect, test } from "vitest";
import { chunkSections } from "../src/chunking.ts";
import { extractPdf } from "../src/extraction/pdf.ts";
import { readFixture } from "./fixtures.ts";

function section(text: string, heading: string | null = null) {
  return { pageIndex: null, pageLabel: null, heading, text };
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
    pageIndex: null,
    pageLabel: null,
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

  const chunks = chunkSections([{ ...section(rows.join("\n")), pageIndex: 3 }]);

  expect(chunks.length).toBeGreaterThan(1);
  for (const line of chunks.flatMap(({ text }) => text.trimEnd().split("\n"))) {
    expect(rows).toContain(line);
  }
});

test("the chunks of a page join back into its text", async () => {
  const { sections } = await extractPdf(await readFixture("irs-tables.pdf"));
  // Too long for the next chunk to repeat, unlike the rows around it.
  const wideRow = `Total | ${"0 | ".repeat(40)}0`;
  const mixedRows = Array.from({ length: 80 }, (_, i) =>
    i % 3 === 0 ? wideRow : `0 | Revenue ${i} | 0`,
  );

  const longWord = `${"x".repeat(1461)} |stuff ${"some heading ".repeat(50).trimEnd()}`;
  for (const page of [
    ...sections,
    { ...section(mixedRows.join("\n")), pageIndex: 3, pageLabel: "iii" },
    { ...section(longWord), pageIndex: 4, pageLabel: "iv" },
  ]) {
    const chunks = chunkSections([page]).map(({ text }) => text);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("")).toBe(page.text);
  }
});

test("joining page chunks preserves a blank line at a chunk boundary", () => {
  const text = `${"word ".repeat(400).trimEnd()}\n\nNext paragraph.`;
  const chunks = chunkSections([{ ...section(text), pageIndex: 1 }]);

  expect(chunks).toHaveLength(2);
  expect(chunks.map(({ text }) => text).join("")).toBe(text);
});
