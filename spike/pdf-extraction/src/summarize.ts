// Usage: node src/summarize.ts out/results.jsonl
// Prints a markdown table with the median of each metric across repeated runs.
import { readFile } from "node:fs/promises";

interface RunSummary {
  approach: string;
  pdf: string;
  totalPages: number;
  pagesReturned: number;
  pageNumbersSequential: boolean;
  wallMs: number;
  maxRssMB: number;
  processCpuSec: number;
  nearEmptyPageCount: number;
  scannedPages?: number[];
  zeroTextImagePages?: number[];
  tableCount?: number;
  failedPages?: number[];
}

const runs: RunSummary[] = (await readFile(process.argv[2], "utf8"))
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const groups = new Map<string, RunSummary[]>();
for (const r of runs) {
  const key = `${r.pdf}\t${r.approach}`;
  groups.set(key, [...(groups.get(key) ?? []), r]);
}

console.log("| PDF | approach | runs | pages | wall s (median) | process CPU s | pages/s (wall) | max RSS MB | near-empty pages | notes |");
console.log("|---|---|---|---|---|---|---|---|---|---|");
for (const group of groups.values()) {
  const r = group[0];
  const wall = median(group.map((g) => g.wallMs)) / 1000;
  const notes = [
    r.pageNumbersSequential && r.pagesReturned === r.totalPages ? "" : "PAGE COUNT/ORDER MISMATCH",
    r.zeroTextImagePages ? `image-only pages: ${r.zeroTextImagePages.length}` : "",
    r.scannedPages ? `inspectPages scanned: ${r.scannedPages.length}` : "",
    r.tableCount !== undefined ? `tables: ${r.tableCount}` : "",
    r.failedPages?.length ? `getTable threw on ${r.failedPages.length} pages` : "",
  ]
    .filter(Boolean)
    .join("; ");
  console.log(
    `| ${r.pdf} | ${r.approach} | ${group.length} | ${r.pagesReturned}/${r.totalPages} | ${wall.toFixed(2)} | ${median(group.map((g) => g.processCpuSec)).toFixed(2)} | ${(r.pagesReturned / wall).toFixed(0)} | ${median(group.map((g) => g.maxRssMB))} | ${r.nearEmptyPageCount} | ${notes} |`,
  );
}
