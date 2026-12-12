import type { Section } from "./extraction/section.ts";

const maxTokens = 400;
const overlapTokens = 50;

// Approximates the embedding model's tokenizer, which splits long words, numbers and symbols.
export function countTokens(text: string) {
  return text.match(/\p{L}{1,6}|\p{N}{1,2}|[^\s\p{L}\p{N}]/gu)?.length ?? 0;
}

// Joined back together, the pieces are the text. A table row is one piece, so it is never split.
function splitIntoPieces(text: string) {
  return text
    .split(/(?<=\n)/)
    .flatMap((line) =>
      line.includes(" | ")
        ? [line]
        : (line.match(/\s*\S{1,200}\s*|\s+/g) ?? []),
    );
}

function splitText(text: string, overlap: number) {
  const chunks: string[] = [];
  const pieces: { text: string; tokens: number }[] = [];
  let tokens = 0;

  for (const pieceText of splitIntoPieces(text)) {
    const piece = { text: pieceText, tokens: countTokens(pieceText) };
    if (pieces.length > 0 && tokens + piece.tokens > maxTokens) {
      chunks.push(pieces.map(({ text }) => text).join(""));
      if (overlap === 0) {
        pieces.length = 0;
        tokens = 0;
      } else {
        while (tokens > overlap) tokens -= pieces.shift()?.tokens ?? 0;
      }
    }
    pieces.push(piece);
    tokens += piece.tokens;
  }
  chunks.push(pieces.map(({ text }) => text).join(""));
  return chunks;
}

export function chunkSections(sections: Section[]): Section[] {
  return sections.flatMap((section) => {
    // PDF pages are read back in order, so their chunks keep exact boundaries.
    const isPage = section.pageIndex !== null;
    return splitText(section.text, isPage ? 0 : overlapTokens).map((text) => ({
      ...section,
      text: isPage ? text : text.trim(),
    }));
  });
}
