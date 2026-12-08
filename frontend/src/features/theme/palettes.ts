import approved from './approved-palettes.json';
export const seasonPalettes = approved;
export type Season = keyof typeof seasonPalettes;
export type ThemePalette = typeof seasonPalettes.spring.day;
export const seasons: { id: Season; name: string }[] = [
  { id: 'spring', name: '봄' },
  { id: 'summer', name: '여름' },
  { id: 'autumn', name: '가을' },
  { id: 'winter', name: '겨울' },
];
