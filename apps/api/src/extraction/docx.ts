import mammoth from "mammoth";
import {
  UnprocessableFileError,
  type Extraction,
  type Section,
} from "./section.ts";

// Leaves pictures out of the HTML, where mammoth would otherwise inline their bytes.
const convertImage = mammoth.images.imgElement(async () => ({ src: "" }));

async function convertToHtml(file: Buffer) {
  try {
    const { value } = await mammoth.convertToHtml(
      { buffer: file },
      { convertImage },
    );
    return value;
  } catch (error) {
    throw new UnprocessableFileError(
      "This DOCX file is damaged and can't be read.",
      { cause: error },
    );
  }
}

function unescapeHtml(text: string) {
  return text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

export async function extractDocx(file: Buffer): Promise<Extraction> {
  const sections: Section[] = [];
  let heading: string | null = null;
  let lines: string[] = [];
  let line = "";
  let cellDepth = 0;

  function takeLine() {
    const text = line.replace(/\s+/g, " ").trim();
    line = "";
    return text;
  }

  function endLine() {
    const text = takeLine();
    if (text) lines.push(text);
  }

  // A heading with nothing under it stands as its own text, so it can still be found.
  function endSection() {
    const text = lines.join("\n") || heading;
    if (text)
      sections.push({ pageIndex: null, pageLabel: null, heading, text });
    lines = [];
  }

  const html = await convertToHtml(file);
  // mammoth escapes every < and > in text and attributes, so each tag can be matched whole.
  for (const [, tag, text] of html.matchAll(/<(\/?\w+)[^>]*>|([^<]+)/g)) {
    if (text) {
      line += unescapeHtml(text);
    } else if (tag === "td" || tag === "th") {
      cellDepth++;
    } else if (tag === "/td" || tag === "/th") {
      cellDepth--;
      line += " | ";
    } else if (tag === "/tr") {
      line = line.slice(0, -" | ".length);
      if (cellDepth === 0) endLine();
    } else if (cellDepth > 0) {
      // A table row stays on one line, whatever its cells contain.
      if (/^(br|\/p|\/li|\/h[1-6])$/.test(tag)) line += " ";
    } else if (/^\/h[1-6]$/.test(tag)) {
      const headingText = takeLine();
      if (headingText) {
        endSection();
        heading = headingText;
      }
    } else if (/^(br|\/?(p|li|ul|ol|h[1-6]))$/.test(tag)) {
      endLine();
    }
  }
  endLine();
  endSection();

  if (sections.length === 0) {
    throw new UnprocessableFileError("This file has no text.");
  }
  return { sections, pageCount: null, unsearchablePages: [] };
}
