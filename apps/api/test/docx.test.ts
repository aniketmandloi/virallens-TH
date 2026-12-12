import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { extractDocx } from "../src/extraction/docx.ts";
import { UnprocessableFileError } from "../src/extraction/section.ts";

const handbook = new URL("fixtures/handbook.docx", import.meta.url);

test("a DOCX file is split by heading, with each table row on one line", async () => {
  const section = { pageIndex: null, pageLabel: null };

  expect(await extractDocx(await readFile(handbook))).toEqual({
    sections: [
      {
        ...section,
        heading: null,
        text: "This handbook applies to all staff.",
      },
      {
        ...section,
        heading: "Working hours",
        text: "Core hours are 10:00 to 16:00 & lunch is < 1 hour.\nRemote days\nTwo per week",
      },
      { ...section, heading: "Leave", text: "Leave" },
      {
        ...section,
        heading: "Entitlement",
        text: "Leave type | Days per year | Notice\nAnnual leave | 25 | Two weeks, in writing\nSick leave | 10 | None\nUnused days expire in March.",
      },
    ],
    pageCount: null,
    unsearchablePages: [],
  });
});

test("a DOCX file that is cut short is refused as damaged", async () => {
  const file = await readFile(handbook);

  await expect(
    extractDocx(file.subarray(0, file.length / 2)),
  ).rejects.toMatchObject({
    constructor: UnprocessableFileError,
    message: "This DOCX file is damaged and can't be read.",
  });
});
