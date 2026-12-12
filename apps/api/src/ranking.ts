import type { Passage } from "./store/chunks.ts";

// The usual reciprocal rank fusion constant. It keeps a single first place from outweighing
// agreement between the rankings.
const rankOffset = 60;

export function fuseRankings(rankings: Passage[][]) {
  const fused = new Map<string, { passage: Passage; score: number }>();
  for (const ranking of rankings) {
    for (const [index, passage] of ranking.entries()) {
      const score = fused.get(passage.chunkId)?.score ?? 0;
      fused.set(passage.chunkId, {
        passage,
        score: score + 1 / (rankOffset + index + 1),
      });
    }
  }
  return [...fused.values()]
    .sort((a, b) => b.score - a.score)
    .map(({ passage }) => passage);
}
