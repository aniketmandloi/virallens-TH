// Usage: node src/run.ts <approach> <pdf> <out.json>
import { writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { approaches } from "./approaches.ts";

const [approachName, pdfPath, outPath] = process.argv.slice(2);
const approach = approaches[approachName];
if (!approach || !pdfPath || !outPath) {
  console.error(`usage: node src/run.ts <${Object.keys(approaches).join("|")}> <pdf> <out.json>`);
  process.exit(2);
}

let peakRss = process.memoryUsage().rss;
const sampler = setInterval(() => {
  peakRss = Math.max(peakRss, process.memoryUsage().rss);
}, 20);

const started = performance.now();
const result = await approach(pdfPath);
const wallMs = performance.now() - started;
clearInterval(sampler);
peakRss = Math.max(peakRss, process.memoryUsage().rss);

const nearEmptyPages = result.pages.filter((p) => p.text.replace(/\s/g, "").length < 20).map((p) => p.page);
const pageNumbersSequential = result.pages.every((p, i) => p.page === result.pages[0].page + i);
const summary = {
  approach: approachName,
  pdf: basename(pdfPath),
  totalPages: result.totalPages,
  pagesReturned: result.pages.length,
  pageNumbersSequential,
  wallMs: Math.round(wallMs),
  pagesPerSec: Number((result.pages.length / (wallMs / 1000)).toFixed(1)),
  sampledPeakRssMB: Math.round(peakRss / 1024 / 1024),
  totalChars: result.pages.reduce((sum, p) => sum + p.text.length, 0),
  nearEmptyPageCount: nearEmptyPages.length,
  nearEmptyPages: nearEmptyPages.length > 40 ? `${nearEmptyPages.slice(0, 40).join(",")},...` : nearEmptyPages.join(","),
  ...result.extra,
};
await writeFile(outPath, JSON.stringify({ ...summary, pages: result.pages }, null, 1));
console.log(JSON.stringify(summary));
