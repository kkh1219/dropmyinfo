/** Register a screen here without changing the application shell or core screens. */
import { lazy, Suspense, type ReactNode } from 'react';
import { Empty } from './ui';
import Capture from './screens/Capture';
import Library from './screens/Library';
import Reader from './screens/Reader';
import Ask from './screens/Ask';
import Editor from './screens/Editor';
import Processing from './screens/Processing';
import Organize from './screens/Organize';
import Trash from './screens/Trash';
import AISettings from './screens/AISettings';
import Backups from './screens/Backups';
import Settings from './screens/Settings';
import Calendar from './screens/Calendar';
import ThemeSettings from './features/theme/ThemeSettings';
const MapPage = lazy(() => import('./screens/MapPage'));
const Experiments = lazy(() => import('./features/experiments/Experiments'));
export type ScreenContext = { id?: string; query: URLSearchParams };
type ScreenDefinition = {
  id: string;
  title: string;
  description?: string;
  placement: 'primary' | 'more' | 'hidden' | 'records' | 'utility' | 'settings';
  render: (context: ScreenContext) => ReactNode;
};
export const screenRegistry: ScreenDefinition[] = [
  {
    id: 'calendar',
    title: '캘린더',
    placement: 'utility',
    render: () => <Calendar />,
  },
  {
    id: 'capture',
    title: '넣기',
    placement: 'primary',
    render: () => <Capture />,
  },
  {
    id: 'find',
    title: '찾기',
    placement: 'primary',
    render: ({ query }) => (
      <Library
        key={'find:' + (query.get('q') || '')}
        find
        initialQuery={query.get('q') || ''}
      />
    ),
  },
  {
    id: 'space',
    title: '공간 3D',
    placement: 'primary',
    render: () => <MapPage />,
  },
  {
    id: 'library',
    title: '기록',
    placement: 'records',
    render: () => <Library find={false} />,
  },
  {
    id: 'reader',
    title: '원문 읽기',
    placement: 'hidden',
    render: ({ id, query }) =>
      id ? (
        <Reader
          id={id}
          block={query.get('block')}
          revision={query.get('revision')}
          focusAnalysis={query.get('analysis') === '1'}
        />
      ) : (
        <Empty>읽을 자료를 선택하세요.</Empty>
      ),
  },
  {
    id: 'ask',
    title: '자료에 질문',
    placement: 'hidden',
    render: ({ query }) => (
      <Ask
        key={
          'ask:' +
          (query.get('document') || '') +
          ':' +
          (query.get('question') || '')
        }
        documentId={query.get('document')}
        initialQuestion={query.get('question') || ''}
      />
    ),
  },
  {
    id: 'editor',
    title: '새 메모',
    placement: 'more',
    render: ({ id, query }) => (
      <Editor
        key={id || query.get('document') || 'new'}
        id={id}
        documentId={query.get('document')}
      />
    ),
  },
  {
    id: 'organize',
    title: '주제 관리',
    placement: 'more',
    render: () => <Organize />,
  },
  {
    id: 'processing',
    title: '처리 현황',
    description: '저장·추출·AI 분석의 진행 상태와 오류를 확인합니다.',
    placement: 'settings',
    render: () => <Processing />,
  },
  { id: 'trash', title: '휴지통', placement: 'more', render: () => <Trash /> },
  {
    id: 'ai',
    title: 'ChatGPT 연결',
    placement: 'utility',
    render: () => <AISettings />,
  },
  {
    id: 'backups',
    title: '백업·복원',
    description: '자동 백업 이력 확인, 백업 다운로드와 복원을 관리합니다.',
    placement: 'settings',
    render: () => <Backups />,
  },
  {
    id: 'settings',
    title: '설정',
    description: '테마·캐릭터 동작과 자료함 운영 설정을 관리합니다.',
    placement: 'more',
    render: () => <Settings />,
  },
  {
    id: 'theme',
    title: '테마 설정',
    placement: 'more',
    render: () => <ThemeSettings />,
  },
  {
    id: 'experiments',
    title: '기능 실험실',
    description: '개발 중인 선택 기능을 살펴보고 켜거나 끕니다.',
    placement: 'settings',
    render: () => <Experiments />,
  },
];
export const primaryNavigation = screenRegistry.filter(
  (s) => s.placement === 'primary',
);
export const moreNavigation = screenRegistry.filter(
  (s) => s.placement === 'more',
);
export const utilityNavigation = screenRegistry.filter(
  (s) => s.placement === 'utility',
);
export const settingsNavigation = screenRegistry.filter(
  (s) => s.placement === 'settings',
);
export function renderScreen(id: string, context: ScreenContext) {
  const screen = screenRegistry.find((s) => s.id === id);
  return (
    <Suspense fallback={<Empty>화면을 불러오고 있습니다.</Empty>}>
      {screen ? (
        screen.render(context)
      ) : (
        <Empty>화면을 찾을 수 없습니다. 상단 메뉴에서 이동하세요.</Empty>
      )}
    </Suspense>
  );
}
