// Usage: node src/check-pages.ts <mutool-page-dir> <approach-out.json>...
// Independent page-number check: mutool writes page-<n>.txt per page. For every page an
// approach returns, compare its token set with mutool pages n-1, n, n+1; the page is
// "aligned" when page n is the best match. Pages with no tokens on either side are skipped.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const [mutoolDir, ...outFiles] = process.argv.slice(2);

function tokens(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z0-9][a-z0-9.,$%-]{2,}/g) ?? []);
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared++;
  return shared / (a.size + b.size - shared);
}

for (const outFile of outFiles) {
  const run = JSON.parse(await readFile(outFile, "utf8"));
  const reference = new Map<number, Set<string>>();
  for (let n = 1; n <= run.totalPages; n++) {
    reference.set(n, tokens(await readFile(join(mutoolDir, `page-${n}.txt`), "utf8")));
  }
  let checked = 0;
  let aligned = 0;
  let similaritySum = 0;
  const misaligned: number[] = [];
  for (const { page, text } of run.pages) {
    const mine = tokens(text);
    const own = jaccard(mine, reference.get(page)!);
    if (mine.size === 0 && reference.get(page)!.size === 0) continue;
    checked++;
    similaritySum += own;
    const neighbours = [page - 1, page + 1].filter((n) => reference.has(n)).map((n) => jaccard(mine, reference.get(n)!));
    if (own > 0 && neighbours.every((s) => own > s)) aligned++;
    else misaligned.push(page);
  }
  console.log(
    JSON.stringify({
      approach: run.approach,
      pdf: run.pdf,
      checked,
      aligned,
      meanJaccardVsMutool: Number((similaritySum / Math.max(checked, 1)).toFixed(3)),
      misaligned: misaligned.slice(0, 20),
    }),
  );
}
