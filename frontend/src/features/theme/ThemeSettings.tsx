import { useState } from 'react';
import { Heading } from '../../ui';
import {
  paletteFor,
  useThemeSettings,
  writeTheme,
  type ThemeSettingsValue,
} from './settings';
import { seasons, type Season } from './palettes';
export default function ThemeSettings() {
  const theme = useThemeSettings(),
    palette = paletteFor(theme);
  const [error, setError] = useState('');
  const automatic = theme.mode === 'auto';
  const choices = [{ id: 'auto', name: '자동' }, ...seasons];
  const select = (id: string) =>
    update({
      version: 2,
      mode: id === 'auto' ? 'auto' : 'manual',
      season: id === 'auto' ? theme.season : (id as Season),
      dark: theme.dark,
    });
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
          {choices.map((s, i) => (
            <button
              type="button"
              role="radio"
              aria-label={s.name}
              className={s.id === 'auto' ? 'season-automatic' : undefined}
              aria-checked={automatic ? s.id === 'auto' : theme.season === s.id}
              tabIndex={
                (automatic ? s.id === 'auto' : theme.season === s.id) ? 0 : -1
              }
              key={s.id}
              onClick={() => select(s.id)}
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
                      ? choices.length - 1
                      : (i + step + choices.length) % choices.length;
                select(choices[next].id);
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
                {(automatic ? s.id === 'auto' : theme.season === s.id)
                  ? '선택됨'
                  : '선택'}
              </span>
            </button>
          ))}
        </div>
        <div className="theme-mode-row">
          <div>
            <h2>다크모드</h2>
            <p>
              {automatic
                ? '자동에서는 오전 7시~오후 7시는 밝게, 그 외 시간은 어둡게 바뀝니다.'
                : '선택한 계절의 밤 색상으로 바꿉니다.'}
            </p>
          </div>
          <button
            type="button"
            className="theme-switch"
            role="switch"
            aria-label="다크모드"
            aria-checked={theme.dark}
            disabled={automatic}
            onClick={() =>
              update({
                version: 2,
                mode: 'manual',
                season: theme.season,
                dark: !theme.dark,
              })
            }
          >
            <span aria-hidden="true" />
            <span>{theme.dark ? '켜짐' : '꺼짐'}</span>
          </button>
        </div>
        <div className="theme-selection" role="status">
          현재 테마: {automatic ? '자동 · ' : ''}
          {seasons.find((s) => s.id === theme.season)!.name} ·{' '}
          {theme.dark ? '다크모드' : '밝은 모드'}
          <span>{palette.label}</span>
        </div>
        <p className="muted">
          자동은 이 기기의 날짜·시간을 기준으로 계절과 밝기를 맞춥니다. 계절을
          직접 선택하면 수동 설정으로 바뀝니다.
        </p>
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
