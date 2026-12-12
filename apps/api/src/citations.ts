import type { Passage } from "./store/chunks.ts";

export type Citation = Passage & { marker: number; snippet: string };

// One or more passage numbers: [1], [1, 2] or [1-3].
const markerPattern = /\[\s*(\d+(?:\s*[-–,;]\s*\d+)*)\s*\]/g;

function toSnippet(text: string) {
  const start = /^.{300}(?=.)/su.exec(text)?.[0];
  return start ? `${start.replace(/\s+\S*$/, "")}…` : text;
}

export function toCitations(passages: Passage[]): Citation[] {
  return passages.map((passage, index) => ({
    ...passage,
    marker: index + 1,
    snippet: toSnippet(passage.text),
  }));
}

function parseNumbers(list: string) {
  return list.split(/[-–,;]/).map(Number);
}

// Undefined unless the reply cites the passages and nothing else. The cited passages are
// renumbered from 1, in the order the reply mentions them.
export function checkCitations(reply: string, passages: Passage[]) {
  if (/NOT\\?_FOUND/i.test(reply)) return undefined;

  const numbers = [...reply.matchAll(markerPattern)].flatMap(([, list]) =>
    parseNumbers(list),
  );
  const isInRange = (number: number) =>
    number >= 1 && number <= passages.length;
  if (numbers.length === 0 || !numbers.every(isInRange)) return undefined;

  const cited = new Set<Passage>();
  const text = reply.replace(markerPattern, (_marker, list: string) =>
    list
      .split(/[,;]/)
      .flatMap((range) => {
        const ends = parseNumbers(range);
        return passages.slice(Math.min(...ends) - 1, Math.max(...ends));
      })
      .map((passage) => {
        cited.add(passage);
        return `[${[...cited].indexOf(passage) + 1}]`;
      })
      .join(""),
  );
  return { text, citations: toCitations([...cited]) };
}
