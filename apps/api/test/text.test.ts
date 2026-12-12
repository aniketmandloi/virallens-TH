import { expect, test } from "vitest";
import { extractText } from "../src/extraction/text.ts";

function sectionsOf(text: string) {
  return extractText(Buffer.from(text)).sections.map(({ heading, text }) => [
    heading,
    text,
  ]);
}

test("text is split into one section per heading", () => {
  expect(
    sectionsOf("Intro\r\n\r\n# Policy\n## Leave\n20 days\n\nper year\n"),
  ).toEqual([
    [null, "Intro"],
    ["Policy", "Policy"],
    ["Leave", "20 days\n\nper year"],
  ]);
});

test("a comment in a code block is not a heading", () => {
  const codeBlock = "```\n# install\nmake\n```";

  expect(sectionsOf(`# Setup\n${codeBlock}`)).toEqual([["Setup", codeBlock]]);
});

test.each([
  ["a NUL byte", Buffer.from("MZ\0program")],
  ["invalid UTF-8", Buffer.from([0x4d, 0x5a, 0x90, 0xff])],
])("a file with %s is refused as unsupported", (_contents, file) => {
  expect(() => extractText(file)).toThrow(
    "Only PDF, DOCX, TXT and Markdown files are supported.",
  );
});

test("a file with no text is refused", () => {
  expect(() => extractText(Buffer.from(" \n"))).toThrow(
    "This file has no text.",
  );
});
