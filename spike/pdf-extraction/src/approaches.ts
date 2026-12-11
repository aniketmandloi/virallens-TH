import { readFile } from "node:fs/promises";
import { rebuildLines, streamLines, CELL_SEPARATOR, type PositionedItem } from "./lines.ts";

export interface PageText {
  page: number;
  text: string;
}

export interface Extraction {
  totalPages: number;
  pages: PageText[];
  extra?: Record<string, unknown>;
}

type Approach = (pdfPath: string) => Promise<Extraction>;

async function loadBytes(pdfPath: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(pdfPath));
}

// A. pdfjs-dist legacy build, one page at a time, own line rebuild.
async function pdfjsExtract(pdfPath: string, toText: (items: PositionedItem[]) => string): Promise<Extraction> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: await loadBytes(pdfPath),
    disableFontFace: true,
    isEvalSupported: false,
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  const pages: PageText[] = [];
  const zeroTextImagePages: number[] = [];
  // PAGE_FIRST/PAGE_LAST measure the cost of one page-range slice of a split ingestion.
  const first = Number(process.env.PAGE_FIRST ?? 1);
  const last = Math.min(Number(process.env.PAGE_LAST ?? doc.numPages), doc.numPages);
  for (let n = first; n <= last; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const items: PositionedItem[] = [];
    for (const it of content.items) {
      if (!("str" in it)) continue;
      const [a, b, , , e, f] = it.transform;
      items.push({ str: it.str, x: e, y: f, width: it.width, fontSize: Math.hypot(a, b) || it.height, angle: Math.atan2(b, a) });
    }
    const text = toText(items);
    if (text.replace(/\s/g, "").length < 20) {
      const ops = await page.getOperatorList();
      const imageOps = new Set([pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintImageMaskXObject]);
      if (ops.fnArray.some((fn) => imageOps.has(fn))) zeroTextImagePages.push(n);
    }
    pages.push({ page: n, text });
    page.cleanup();
  }
  const totalPages = doc.numPages;
  await loadingTask.destroy();
  return { totalPages, pages, extra: { zeroTextImagePages } };
}

// B. unpdf extractText, whole document in one call.
async function unpdfText(pdfPath: string): Promise<Extraction> {
  const { extractText } = await import("unpdf");
  const { totalPages, text } = await extractText(await loadBytes(pdfPath), { mergePages: false });
  return { totalPages, pages: text.map((t, i) => ({ page: i + 1, text: t })) };
}

// B2. unpdf extractTextItems fed through the same line rebuild as A. Its items carry no
// baseline direction, so rotated text is rebuilt as if upright.
async function unpdfItemsLines(pdfPath: string): Promise<Extraction> {
  const { extractTextItems } = await import("unpdf");
  const { totalPages, items } = await extractTextItems(await loadBytes(pdfPath));
  return {
    totalPages,
    pages: items.map((pageItems, i) => ({ page: i + 1, text: rebuildLines(pageItems.map((it) => ({ ...it, angle: 0 }))) })),
  };
}

// B3. unpdf inspectPages for scanned-page detection.
async function unpdfInspect(pdfPath: string): Promise<Extraction> {
  const { inspectPages } = await import("unpdf");
  const { totalPages, pages } = await inspectPages(await loadBytes(pdfPath));
  const scannedPages = pages
    .map((p, i) => ({ ...p, page: i + 1 }))
    .filter((p) => p.textLength - p.invisibleTextLength < 20 && p.imageCoverage > 0.8)
    .map((p) => p.page);
  return {
    totalPages,
    pages: pages.map((p, i) => ({ page: i + 1, text: JSON.stringify(p) })),
    extra: { scannedPages },
  };
}

// C. pdf-parse v2 getText, its own line/cell heuristics.
async function pdfparseText(pdfPath: string): Promise<Extraction> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: await loadBytes(pdfPath) });
  const result = await parser.getText({ cellSeparator: CELL_SEPARATOR, pageJoiner: "" });
  await parser.destroy();
  return { totalPages: result.total, pages: result.pages.map((p) => ({ page: p.num, text: p.text })) };
}

// C2. pdf-parse v2 getTable, one page per call because one bad page throws for the whole call.
async function pdfparseTable(pdfPath: string): Promise<Extraction> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: await loadBytes(pdfPath) });
  const { total } = await parser.getInfo();
  const pages: PageText[] = [];
  const failedPages: number[] = [];
  let tableCount = 0;
  for (let n = 1; n <= total; n++) {
    let tables: string[][][] = [];
    try {
      tables = (await parser.getTable({ partial: [n] })).pages.flatMap((p) => p.tables);
    } catch {
      failedPages.push(n);
    }
    tableCount += tables.length;
    pages.push({ page: n, text: tables.map((t) => t.map((row) => row.join(CELL_SEPARATOR)).join("\n")).join("\n\n") });
  }
  await parser.destroy();
  return {
    totalPages: total,
    pages,
    extra: { tableCount, pagesWithTables: pages.filter((p) => p.text !== "").length, failedPages },
  };
}

export const approaches: Record<string, Approach> = {
  "pdfjs-lines": (pdfPath) => pdfjsExtract(pdfPath, rebuildLines),
  "pdfjs-stream": (pdfPath) => pdfjsExtract(pdfPath, streamLines),
  "unpdf-text": unpdfText,
  "unpdf-items-lines": unpdfItemsLines,
  "unpdf-inspect": unpdfInspect,
  "pdfparse-text": pdfparseText,
  "pdfparse-table": pdfparseTable,
};
