import { expect, it } from 'vitest';
import { layoutLabels } from './labels';
it('좁은 화면 가장자리에서 선택한 제목을 화면 안에 유지한다', () => {
  const rows = layoutLabels(
    [{ id: 'edge', x: 50, y: 210, z: 0, group: false }],
    { width: 280, height: 500, top: 100, bottom: 50 },
    'edge',
    new Set(),
  );
  expect(rows.map((r) => r.id)).toEqual(['edge']);
});
it('겹치는 자료에서는 선택한 제목을 우선하고 툴바와 화면 밖을 피한다', () => {
  const rows = layoutLabels(
    [
      { id: 'other', x: 150, y: 240, z: 0, group: false },
      { id: 'selected', x: 150, y: 240, z: 0, group: false },
    ],
    { width: 320, height: 500, top: 90, bottom: 60 },
    'selected',
    new Set(),
  );
  expect(rows[0].id).toBe('selected');
  for (const r of rows) {
    expect(r.x).toBeGreaterThanOrEqual(8);
    expect(r.x + r.w).toBeLessThanOrEqual(312);
    expect(r.y).toBeGreaterThanOrEqual(90);
    expect(r.y + r.h).toBeLessThanOrEqual(440);
  }
  for (let i = 0; i < rows.length; i++)
    for (const b of rows.slice(i + 1)) {
      const a = rows[i];
      expect(
        a.x + a.w <= b.x ||
          b.x + b.w <= a.x ||
          a.y + a.h <= b.y ||
          b.y + b.h <= a.y,
      ).toBe(true);
    }
});
it('카메라 뒤의 제목을 숨기고 긴 제목도 선택 영역을 확보한다', () => {
  const rows = layoutLabels(
    [
      { id: 'behind', x: 100, y: 200, z: 2, group: false },
      { id: 'chosen', x: 160, y: 300, z: 0, group: false },
    ],
    { width: 320, height: 500, top: 90, bottom: 60 },
    'chosen',
    new Set(),
  );
  expect(rows.map((r) => r.id)).toEqual(['chosen']);
  expect(rows[0].w).toBeGreaterThan(160);
  expect(rows[0].h).toBeGreaterThanOrEqual(44);
});
