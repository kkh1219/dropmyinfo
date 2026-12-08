import { describe, it, expect } from 'vitest';
import {
  screenRegistry,
  primaryNavigation,
  moreNavigation,
  settingsNavigation,
} from './screenRegistry';
describe('화면 등록 규칙', () => {
  it('기존 핵심 메뉴의 순서와 이름을 보존한다', () =>
    expect(primaryNavigation.map((s) => s.title)).toEqual([
      '넣기',
      '찾기',
      '공간 3D',
    ]));
  it('화면 ID가 겹치지 않는다', () =>
    expect(new Set(screenRegistry.map((s) => s.id)).size).toBe(
      screenRegistry.length,
    ));
  it('관리 도구는 설정으로 모으고 더보기에는 일상 작업만 남긴다', () => {
    expect(moreNavigation.map((s) => s.id)).toEqual([
      'editor',
      'organize',
      'trash',
      'settings',
      'theme',
    ]);
    expect(settingsNavigation.map((s) => s.id)).toEqual([
      'processing',
      'backups',
      'experiments',
    ]);
    expect(primaryNavigation.some((s) => s.id === 'experiments')).toBe(false);
  });
});
