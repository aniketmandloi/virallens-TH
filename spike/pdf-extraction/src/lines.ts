// Rebuilds reading lines from positioned text items so table rows stay on one line.
// Coordinates are PDF user space: origin bottom-left, y grows upward.
export interface PositionedItem {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  // Baseline direction in radians; landscape tables printed on portrait pages run at pi/2.
  angle: number;
}

export const CELL_SEPARATOR = " | ";

// Rotates each orientation group so its baseline is horizontal, keeping content-stream order.
function uprightGroups(items: PositionedItem[]): PositionedItem[][] {
  const byOrientation = new Map<number, PositionedItem[]>();
  for (const it of items) {
    if (it.str.trim() === "") continue;
    const quarter = ((Math.round(it.angle / (Math.PI / 2)) % 4) + 4) % 4;
    const theta = (quarter * Math.PI) / 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const upright = { ...it, x: it.x * cos + it.y * sin, y: -it.x * sin + it.y * cos };
    const group = byOrientation.get(quarter) ?? [];
    group.push(upright);
    byOrientation.set(quarter, group);
  }
  return [...byOrientation.values()];
}

// Geometric: group by y across the whole page, order by x. Rows stay rows whatever the
// stream order, but side-by-side prose columns get interleaved line by line.
export function rebuildLines(items: PositionedItem[], cellGapEm = 1.0): string {
  return uprightGroups(items).map((group) => rebuildUpright(group, cellGapEm)).join("\n");
}

// Stream order: a new line starts when y moves or x jumps back; a wide x gap on the same
// line becomes a cell separator. Prose columns stay intact; rows stay rows only when the
// generator writes tables row by row.
export function streamLines(items: PositionedItem[], cellGapEm = 1.0): string {
  return uprightGroups(items)
    .map((group) => {
      let out = "";
      let prev: PositionedItem | undefined;
      for (const it of group) {
        if (prev) {
          const em = Math.max(prev.fontSize, it.fontSize, 1);
          const gap = it.x - (prev.x + prev.width);
          const sameLine = Math.abs(it.y - prev.y) <= Math.max(2, 0.5 * em) && gap > -em;
          if (!sameLine) out += "\n";
          else if (gap > cellGapEm * em) out += CELL_SEPARATOR;
          else if (gap > 0.15 * em && !out.endsWith(" ") && !it.str.startsWith(" ")) out += " ";
        }
        out += it.str;
        prev = it;
      }
      return out
        .split("\n")
        .map((line) => line.replace(/\s+/g, " ").trim())
        .join("\n");
    })
    .join("\n");
}

function rebuildUpright(visible: PositionedItem[], cellGapEm: number): string {
  visible.sort((a, b) => b.y - a.y || a.x - b.x);

  const lines: PositionedItem[][] = [];
  let current: PositionedItem[] = [];
  let lineY = Number.NaN;
  for (const it of visible) {
    const tolerance = Math.max(2, 0.5 * it.fontSize);
    if (current.length > 0 && Math.abs(it.y - lineY) <= tolerance) {
      current.push(it);
    } else {
      if (current.length > 0) lines.push(current);
      current = [it];
      lineY = it.y;
    }
  }
  if (current.length > 0) lines.push(current);

  return lines
    .map((line) => {
      line.sort((a, b) => a.x - b.x);
      let out = "";
      let prev: PositionedItem | undefined;
      for (const it of line) {
        if (prev) {
          const gap = it.x - (prev.x + prev.width);
          const em = Math.max(prev.fontSize, it.fontSize, 1);
          if (gap > cellGapEm * em) out += CELL_SEPARATOR;
          else if (gap > 0.15 * em && !out.endsWith(" ") && !it.str.startsWith(" ")) out += " ";
        }
        out += it.str;
        prev = it;
      }
      return out.replace(/\s+/g, " ").trim();
    })
    .join("\n");
}
