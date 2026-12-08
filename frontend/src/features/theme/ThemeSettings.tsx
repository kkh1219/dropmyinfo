import { useState } from 'react';
import { Heading } from '../../ui';
import {
  paletteFor,
  useThemeSettings,
  writeTheme,
  type ThemeSettingsValue,
} from './settings';
import { seasons } from './palettes';
export default function ThemeSettings() {
  const theme = useThemeSettings(),
    palette = paletteFor(theme);
  const [error, setError] = useState('');
  const update = (next: ThemeSettingsValue) => {
    try {
      writeTheme(next);
      setError('');
    } catch {
      setError(
        '테마를 저장하지 못했어요. 브라우저의 저장 공간과 설정을 확인한 뒤 다시 선택해 주세요.',
      );
    }
  };
  return (
    <section className="theme-settings">
      <Heading
        title="테마 설정"
        description="계절과 다크모드를 조합해 나만의 분위기를 골라 보세요."
      />
      <div className="panel theme-panel">
        <div role="radiogroup" aria-label="계절" className="season-options">
          {seasons.map((s, i) => (
            <button
              type="button"
              role="radio"
              aria-label={s.name}
              aria-checked={theme.season === s.id}
              tabIndex={theme.season === s.id ? 0 : -1}
              key={s.id}
              onClick={() => update({ ...theme, season: s.id })}
              onKeyDown={(e) => {
                const step = ['ArrowRight', 'ArrowDown'].includes(e.key)
                  ? 1
                  : ['ArrowLeft', 'ArrowUp'].includes(e.key)
                    ? -1
                    : 0;
                if (!step && !['Home', 'End'].includes(e.key)) return;
                e.preventDefault();
                const next =
                  e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? 3
                      : (i + step + 4) % 4;
                update({ ...theme, season: seasons[next].id });
                e.currentTarget.parentElement
                  ?.querySelectorAll<HTMLButtonElement>('button')
                  [next].focus();
              }}
            >
              <span
                className={'season-symbol season-' + s.id}
                aria-hidden="true"
              />
              <strong>{s.name}</strong>
              <span className="season-check" aria-hidden="true">
                {theme.season === s.id ? '선택됨' : '선택'}
              </span>
            </button>
          ))}
        </div>
        <div className="theme-mode-row">
          <div>
            <h2>다크모드</h2>
            <p>선택한 계절의 밤 색상으로 바꿉니다.</p>
          </div>
          <button
            type="button"
            className="theme-switch"
            role="switch"
            aria-label="다크모드"
            aria-checked={theme.dark}
            onClick={() => update({ ...theme, dark: !theme.dark })}
          >
            <span aria-hidden="true" />
            <span>{theme.dark ? '켜짐' : '꺼짐'}</span>
          </button>
        </div>
        <div className="theme-selection" role="status">
          현재 테마: {seasons.find((s) => s.id === theme.season)!.name} ·{' '}
          {theme.dark ? '다크모드' : '밝은 모드'}
          <span>{palette.label}</span>
        </div>
        <p className="muted">
          이 브라우저에 저장되며 다음에 접속해도 유지됩니다.
        </p>
        {error && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
