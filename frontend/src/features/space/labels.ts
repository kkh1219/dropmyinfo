export type ProjectedLabel = {
  id: string;
  x: number;
  y: number;
  z: number;
  group: boolean;
};
export function layoutLabels(
  labels: ProjectedLabel[],
  view: { width: number; height: number; top: number; bottom: number },
  selected: string,
  neighbors: Set<string>,
) {
  const rank = (l: ProjectedLabel) =>
    l.id === selected ? 0 : l.group ? 1 : neighbors.has(l.id) ? 2 : 3;
  const placed: { id: string; x: number; y: number; w: number; h: number }[] =
    [];
  for (const l of [...labels].sort((a, b) => rank(a) - rank(b))) {
    if (l.z <= -1 || l.z >= 1) continue;
    const w = Math.min(
        l.id === selected ? 248 : l.group ? 172 : 168,
        view.width - 24,
      ),
      h = l.id === selected ? 56 : 48;
    const options = l.group
      ? [
          [l.x - w / 2, l.y - h - 16],
          [l.x + 12, l.y - h / 2],
        ]
      : [
          [l.x + 12, l.y - h / 2],
          [l.x - w - 12, l.y - h / 2],
          [l.x - w / 2, l.y - h - 14],
        ];
    if (
      l.id === selected &&
      l.x >= 0 &&
      l.x <= view.width &&
      l.y >= 0 &&
      l.y <= view.height
    )
      options.push([
        Math.min(view.width - w - 8, Math.max(8, l.x - w / 2)),
        Math.min(
          view.height - view.bottom - h - 8,
          Math.max(view.top + 8, l.y - h / 2),
        ),
      ]);
    const spot = options.find(
      ([x, y]) =>
        x >= 8 &&
        x + w <= view.width - 8 &&
        y >= view.top + 8 &&
        y + h <= view.height - view.bottom - 8 &&
        !placed.some(
          (r) =>
            x < r.x + r.w + 6 &&
            x + w + 6 > r.x &&
            y < r.y + r.h + 6 &&
            y + h + 6 > r.y,
        ),
    );
    if (spot) placed.push({ id: l.id, x: spot[0], y: spot[1], w, h });
  }
  return placed;
}
