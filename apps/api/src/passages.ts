import { countTokens } from "./chunking.ts";
import type { Passage } from "./store/chunks.ts";

const maxPassages = 8;
const maxTokens = 5500;

// Keeps the best-ranked chunk of each PDF page, since each page is sent once.
export function selectPassages(ranked: Passage[]) {
  const seen = new Set<string>();
  const selected: Passage[] = [];
  for (const passage of ranked) {
    if (passage.pageIndex !== null) {
      const page = `${passage.versionId} ${passage.pageIndex}`;
      if (seen.has(page)) continue;
      seen.add(page);
    }
    selected.push(passage);
    if (selected.length === maxPassages) break;
  }
  return selected;
}

// A table's rows may need column headings elsewhere on the page.
export function fitPassages(
  selected: Passage[],
  pageTexts: Map<string, string>,
) {
  const fitted: Passage[] = [];
  let remainingTokens = maxTokens;
  for (const passage of selected) {
    const page = pageTexts.get(passage.chunkId);
    const text =
      page && countTokens(page) <= remainingTokens ? page : passage.text;
    const tokens = countTokens(text);
    // Keep the first chunk even when a single wide table row exceeds the budget.
    if (tokens > remainingTokens && fitted.length > 0) break;
    fitted.push({ ...passage, text });
    remainingTokens -= tokens;
  }
  return fitted;
}
