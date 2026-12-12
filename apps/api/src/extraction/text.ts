import {
  UnprocessableFileError,
  unsupportedFileMessage,
  type Extraction,
  type Section,
} from "./section.ts";

function decode(file: Buffer) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(file);
    if (!text.includes("\0")) return text;
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
  }
  throw new UnprocessableFileError(unsupportedFileMessage);
}

export function extractText(file: Buffer): Extraction {
  const sections: Section[] = [];
  let heading: string | null = null;
  let lines: string[] = [];
  let insideCodeBlock = false;

  // A heading with nothing under it stands as its own text, so it can still be found.
  function endSection() {
    const text = lines.join("\n").trim() || heading;
    if (text)
      sections.push({ pageIndex: null, pageLabel: null, heading, text });
  }

  for (const line of decode(file).split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) insideCodeBlock = !insideCodeBlock;
    const headingText = /^ {0,3}#{1,6}[ \t]+(\S.*)$/.exec(line)?.[1].trim();
    if (headingText && !insideCodeBlock) {
      endSection();
      heading = headingText;
      lines = [];
    } else {
      lines.push(line);
    }
  }
  endSection();

  if (sections.length === 0) {
    throw new UnprocessableFileError("This file has no text.");
  }
  return { sections, pageCount: null, unsearchablePages: [] };
}
