import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { extractPdf } from "../src/extraction/pdf.ts";
import { UnprocessableFileError } from "../src/extraction/section.ts";

function readFixture(name: string) {
  return readFile(new URL(`fixtures/${name}`, import.meta.url));
}

test("each page of a report becomes a section with its printed page number", async () => {
  const { sections, pageCount, unsearchablePages } = await extractPdf(
    await readFixture("irs-tables.pdf"),
  );

  expect(pageCount).toBe(2);
  expect(unsearchablePages).toEqual([]);
  expect(
    sections.map(({ pageIndex, pageLabel, heading }) => ({
      pageIndex,
      pageLabel,
      heading,
    })),
  ).toEqual([
    { pageIndex: 1, pageLabel: "22", heading: null },
    { pageIndex: 2, pageLabel: "50", heading: null },
  ]);
});

test("a table row stays on one line with its cells separated", async () => {
  const { sections } = await extractPdf(await readFixture("irs-tables.pdf"));

  expect(sections[0].text.split("\n")).toContain(
    "Student loan interest deduction | 12,719 | 14,145 | 10,104 | 7,753 | -20.6 | -45.2",
  );
});

test("a table printed sideways reads as rows", async () => {
  const { sections } = await extractPdf(await readFixture("irs-tables.pdf"));

  expect(sections[1].text.split("\n")).toContain(
    "$5,000 under $10,000 | 10,107,829 | 76,144,251 | 113,774 | 2,673,565 | 9,993,055 | 132,022,645 | 322,443 | 1,220,424 | 279,212 | 138,719 | 279,212 | 138,719",
  );
});

test("side-by-side columns of prose don't interleave", async () => {
  const { sections } = await extractPdf(await readFixture("irs-tables.pdf"));

  expect(sections[0].text).toContain(
    "The largest itemized deduction for 2020 was charita-\nble contributions, followed by interest paid and taxes paid.",
  );
});

test("scanned pages are listed as unsearchable and blank pages are not", async () => {
  expect(await extractPdf(await readFixture("partly-scanned.pdf"))).toEqual({
    sections: [
      {
        pageIndex: 1,
        pageLabel: null,
        heading: null,
        text: "The warranty covers parts and labour for 24 months.",
      },
    ],
    pageCount: 4,
    unsearchablePages: [2, 4],
  });
});

test.each([
  [
    "all-scanned.pdf",
    "This PDF is scanned images with no text. Text recognition (OCR) isn't supported.",
  ],
  ["501-pages.pdf", "PDFs can be at most 500 pages."],
  [
    "password-protected.pdf",
    "This PDF is password-protected. Upload a copy without a password.",
  ],
])("%s is refused with the reason", async (name, reason) => {
  await expect(extractPdf(await readFixture(name))).rejects.toEqual(
    new UnprocessableFileError(reason),
  );
});

test("a PDF that is cut short or overwritten in places is refused as damaged", async () => {
  const file = await readFixture("irs-tables.pdf");
  const overwritten = Buffer.from(file).fill(0, 30_000, 45_000);

  for (const damaged of [file.subarray(0, file.length / 2), overwritten]) {
    await expect(extractPdf(damaged)).rejects.toMatchObject({
      constructor: UnprocessableFileError,
      message: "This PDF is damaged and can't be read.",
    });
  }
});
