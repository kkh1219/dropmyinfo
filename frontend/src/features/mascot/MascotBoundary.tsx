import { Component, type ReactNode } from 'react';
/** Optional animation must never replace the owner's capture/search interface. */
export default class MascotBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <span className="home-sr-only" role="status">
        캐릭터를 불러오지 못했어요. 입력과 검색은 계속 사용할 수 있어요.
      </span>
    ) : (
      this.props.children
    );
  }
}
