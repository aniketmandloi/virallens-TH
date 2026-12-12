import {
  getDocument,
  InvalidPDFException,
  OPS,
  PasswordException,
  VerbosityLevel,
  type PDFPageProxy,
} from "pdfjs-dist/legacy/build/pdf.mjs";
// pdfjs otherwise loads its worker from a computed path, which Vercel leaves out of the function.
import "pdfjs-dist/legacy/build/pdf.worker.mjs";
import {
  UnprocessableFileError,
  type Extraction,
  type Section,
} from "./section.ts";

const maxPages = 500;
const minPageCharacters = 20;
const maxHeadingCharacters = 300;

// "(in thousands)", "Millions of dollars", "($ millions)", "$'000", "except per share data", "Percent of sales".
const unitPattern =
  /\bin\b[^.|]{0,20}\b(?:thousands|millions|billions|lakhs|crores)\b|\b(?:thousands|millions|billions) of (?:[\w.]+ )?(?:dollars|euros|pounds)\b|[($€£][^)|]{0,12}\b(?:thousands|millions|billions)\b|(?:[$€£]|['’])000s?\b|\b000s\b|\bexcept (?:for )?(?:per[- ])?share\b|^\W*(?:as a )?percent(?:age)? of\b/i;

// "Table 1.2. All Returns" and "NOTE 5 Leases", but not the sentence "Table 1.2 shows".
const titlePattern =
  /^(?:Table|TABLE|Figure|FIGURE|Exhibit|EXHIBIT|Schedule|SCHEDULE|Note|NOTE) (?:[A-Z]?-?\d[\w-]*(?:\.\w+)*|[IVX]+|[A-Z])(?:[.:]?$|[.:]? [^a-z])/;

const imageOperators = new Set([
  OPS.paintImageXObject,
  OPS.paintImageXObjectRepeat,
  OPS.paintInlineImageXObject,
  OPS.paintInlineImageXObjectGroup,
  OPS.paintImageMaskXObject,
  OPS.paintImageMaskXObjectGroup,
  OPS.paintImageMaskXObjectRepeat,
]);

// In PDF user space: the origin is at the bottom left and y grows upwards.
type PositionedText = {
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
};

// Landscape tables printed on portrait pages run sideways. Turning each direction upright keeps
// their rows readable.
function groupUpright(
  items: Awaited<ReturnType<PDFPageProxy["getTextContent"]>>["items"],
) {
  const groups = new Map<number, PositionedText[]>();
  for (const item of items) {
    if (!("str" in item) || item.str.trim() === "") continue;
    const [a, b, , , x, y] = item.transform;
    const quarterTurns = (Math.round(Math.atan2(b, a) / (Math.PI / 2)) + 4) % 4;
    const cos = Math.cos((quarterTurns * Math.PI) / 2);
    const sin = Math.sin((quarterTurns * Math.PI) / 2);
    const group = groups.get(quarterTurns) ?? [];
    group.push({
      text: item.str,
      x: x * cos + y * sin,
      y: y * cos - x * sin,
      width: item.width,
      fontSize: Math.hypot(a, b) || item.height,
    });
    groups.set(quarterTurns, group);
  }
  return [...groups.values()];
}

// Keeps the order the file draws text in, so side-by-side columns of prose don't interleave.
function joinLines(items: PositionedText[]) {
  let joined = "";
  let previous: PositionedText | undefined;
  for (const item of items) {
    if (previous) {
      const em = Math.max(previous.fontSize, item.fontSize, 1);
      const gap = item.x - (previous.x + previous.width);
      const isSameLine =
        Math.abs(item.y - previous.y) <= Math.max(2, 0.5 * em) && gap > -em;
      if (!isSameLine) joined += "\n";
      else if (gap > em) joined += " | ";
      else if (gap > 0.15 * em) joined += " ";
    }
    joined += item.text;
    previous = item;
  }
  return joined
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n");
}

// The page's table titles and units, which every passage cut from the page needs: a figure without
// its "in thousands" is wrong.
function findHeading(text: string) {
  const lines = [...new Set(text.split("\n"))].filter(
    ({ length }) => length <= maxHeadingCharacters,
  );
  const unitLines = lines.filter((line) => unitPattern.test(line));
  const titles = lines.filter((line) => titlePattern.test(line));

  const separator = "; ";
  const kept = new Set<string>();
  let remaining = maxHeadingCharacters;
  for (const line of new Set([...unitLines, ...titles])) {
    if (line.length > remaining) continue;
    kept.add(line);
    remaining -= line.length + separator.length;
  }
  return lines.filter((line) => kept.has(line)).join(separator) || null;
}

async function isScanned(page: PDFPageProxy, text: string) {
  if (text.replace(/\s/g, "").length >= minPageCharacters) return false;
  const { fnArray } = await page.getOperatorList();
  return fnArray.some((operator) => imageOperators.has(operator));
}

// pdfjs reports damage it finds after opening the file as an error class it doesn't export.
function isDamage(error: unknown) {
  return (
    error instanceof InvalidPDFException ||
    (error instanceof Error && error.name === "UnknownErrorException")
  );
}

export async function extractPdf(file: Buffer): Promise<Extraction> {
  const loadingTask = getDocument({
    data: new Uint8Array(file),
    verbosity: VerbosityLevel.ERRORS,
  });
  try {
    const pdf = await loadingTask.promise;
    if (pdf.numPages > maxPages) {
      throw new UnprocessableFileError(
        `PDFs can be at most ${maxPages} pages.`,
      );
    }

    const pageLabels = await pdf.getPageLabels();
    const sections: Section[] = [];
    const unsearchablePages: number[] = [];
    for (let pageIndex = 1; pageIndex <= pdf.numPages; pageIndex++) {
      const page = await pdf.getPage(pageIndex);
      const { items } = await page.getTextContent();
      const text = groupUpright(items).map(joinLines).join("\n");
      if (await isScanned(page, text)) {
        unsearchablePages.push(pageIndex);
      } else if (text) {
        const pageLabel = pageLabels?.[pageIndex - 1] || null;
        const heading = findHeading(text);
        sections.push({ pageIndex, pageLabel, heading, text });
      }
      page.cleanup();
    }

    if (sections.length === 0) {
      throw new UnprocessableFileError(
        unsearchablePages.length > 0
          ? "This PDF is scanned images with no text. Text recognition (OCR) isn't supported."
          : "This file has no text.",
      );
    }
    return { sections, pageCount: pdf.numPages, unsearchablePages };
  } catch (error) {
    if (error instanceof PasswordException) {
      throw new UnprocessableFileError(
        "This PDF is password-protected. Upload a copy without a password.",
      );
    }
    if (isDamage(error)) {
      throw new UnprocessableFileError(
        "This PDF is damaged and can't be read.",
        { cause: error },
      );
    }
    throw error;
  } finally {
    await loadingTask.destroy();
  }
}
