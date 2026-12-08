import originals from './palettes.json';
import alternatives from './alternatives.json';
export type Palette = (typeof originals)[number] & {
  family: 'original' | 'recommended';
  sourceId: string;
  label: string;
  reason: string;
};
export const originalPalettes: Palette[] = originals.map((p) => ({
  ...p,
  family: 'original',
  sourceId: p.id,
  label: '원안',
  reason: '색상표에서 고른 기존 조합이에요.',
}));
export const recommendedPalettes: Palette[] = alternatives.map((a) => {
  const base = originals.find((p) => p.id === a.sourceId)!;
  return {
    ...base,
    ...a,
    name: `${base.name} 추천`,
    family: 'recommended',
    mood: `${a.label} · ${a.reason}`,
  };
});
export const palettes: Palette[] = [
  ...originalPalettes,
  ...recommendedPalettes,
];
