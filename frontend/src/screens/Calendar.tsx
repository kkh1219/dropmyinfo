import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { api, citationPath, go, Row } from '../api';
import { Button, Ctx, Heading, Notice, useAction, useData } from '../ui';
import { useContext } from 'react';
function currentMonth() {
  return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7);
}
function shiftMonth(value: string, delta: number) {
  const [y, m] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}
export default function Calendar() {
  const [month, setMonth] = useState(currentMonth),
    [selected, setSelected] = useState<Row | null>(null),
    [title, setTitle] = useState(''),
    [date, setDate] = useState(''),
    [includeHidden, setIncludeHidden] = useState(false);
  const detail = useRef<HTMLElement>(null);
  useEffect(() => {
    if (selected) detail.current?.focus();
  }, [selected?.id]);
  useEffect(() => {
    setSelected(null);
  }, [month, includeHidden]);
  const { data, error } = useData(
      '/calendar?month=' + month + '&include_hidden=' + includeHidden,
    ),
    action = useAction(),
    { changed } = useContext(Ctx);
  const pick = (item: Row) => {
    setSelected(item);
    setTitle(item.title);
    setDate(item.date);
  };
  const save = (state: string) => {
    if (!selected) return;
    action
      .run(
        () =>
          api('/calendar/entries', 'POST', {
            document_id: selected.document_id,
            candidate_id: selected.id,
            state,
            title,
            date,
            expected_version: data?.version,
          }),
        state === 'saved' ? '일정을 저장했습니다.' : '후보를 제외했습니다.',
      )
      .then((r) => {
        if (r) setSelected(null);
      });
  };
  const start = new Date(month + '-01T00:00:00Z').getUTCDay(),
    [year, mon] = month.split('-').map(Number),
    days = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const items: Row[] = data?.items || [];
  return (
    <div className="calendar-page">
      <Heading
        title="자료 속 일정"
        description="원문에서 찾은 날짜를 확인하고 일정으로 보관하세요."
      />
      <div className="calendar-toolbar">
        <button
          className="canvas-icon"
          aria-label="이전 달"
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <ChevronLeft />
        </button>
        <label>
          <span className="home-sr-only">일정 월</span>
          <input
            type="month"
            aria-label="일정 월"
            value={month}
            onChange={(e) => {
              if (/^\d{4}-\d{2}$/.test(e.target.value)) {
                setMonth(e.target.value);
                setSelected(null);
              }
            }}
          />
        </label>
        <button
          className="canvas-icon"
          aria-label="다음 달"
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <ChevronRight />
        </button>
        <button className="btn" onClick={() => setMonth(currentMonth())}>
          이번 달
        </button>
        <div className="grow" />
        <span className="calendar-key">확인 전 후보 · 저장한 일정</span>
        <label className="calendar-hidden-toggle">
          <input
            type="checkbox"
            checked={includeHidden}
            onChange={(e) => setIncludeHidden(e.target.checked)}
          />
          제외한 항목도 보기
        </label>
      </div>
      {error ? (
        <Notice error>{error}</Notice>
      ) : !data ? (
        <p role="status">일정을 불러오고 있습니다.</p>
      ) : (
        <>
          {!!data.pending_count && (
            <Notice>
              {data.pending_count}개 자료의 본문 준비 또는 추가 확인이
              필요합니다. <Button onClick={changed}>다시 확인</Button>
            </Notice>
          )}
          <div className="calendar-grid" aria-label={month + ' 월간 일정'}>
            {['일', '월', '화', '수', '목', '금', '토'].map((d) => (
              <div className="calendar-weekday" key={d}>
                {d}
              </div>
            ))}
            {Array.from({ length: start }, (_, i) => (
              <div className="calendar-day is-padding" key={'pad' + i} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const day = month + '-' + String(i + 1).padStart(2, '0');
              return (
                <div className="calendar-day" key={day}>
                  <time dateTime={day}>{i + 1}</time>
                  {items
                    .filter((x) => x.date === day)
                    .map((item) => (
                      <button
                        key={item.id}
                        className={'calendar-event ' + item.state}
                        onClick={() => pick(item)}
                      >
                        <span className="calendar-event-name">
                          {item.title}
                        </span>
                        <small>
                          {item.state === 'saved'
                            ? '저장됨'
                            : item.state === 'dismissed'
                              ? '제외됨'
                              : '확인 전'}
                        </small>
                      </button>
                    ))}
                </div>
              );
            })}
          </div>
          <div className="calendar-agenda" aria-label="이달의 일정 목록">
            {items.map((item) => (
              <button
                key={item.id}
                className="calendar-agenda-item"
                onClick={() => pick(item)}
              >
                <time dateTime={item.date}>{item.date.slice(5)}</time>
                <span>
                  <strong>{item.title}</strong>
                  <small>
                    {item.state === 'saved'
                      ? '저장됨'
                      : item.state === 'dismissed'
                        ? '제외됨'
                        : '확인 전 후보'}{' '}
                    · {item.document_title}
                  </small>
                </span>
              </button>
            ))}
          </div>
          {!items.length && (
            <div className="calendar-empty">
              <CalendarDays />
              <p>이달에 확인할 일정이 없습니다.</p>
              <small>
                연도가 명확한 날짜와 일정 문맥이 있는 자료에서 후보를 모읍니다.
              </small>
            </div>
          )}
        </>
      )}
      {selected && (
        <section
          ref={detail}
          tabIndex={-1}
          className="panel calendar-detail stack"
          aria-label="일정 확인"
        >
          <div className="row between">
            <h2>
              {selected.state === 'saved'
                ? '저장한 일정 수정'
                : '원문에서 찾은 일정 후보'}
            </h2>
            <button
              className="canvas-icon"
              aria-label="일정 상세 닫기"
              onClick={() => setSelected(null)}
            >
              <X />
            </button>
          </div>
          <label className="form-field">
            일정 이름
            <input
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="form-field">
            날짜
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <blockquote>{selected.quote}</blockquote>
          {selected.year_basis === 'document-title' && (
            <p className="field-help">
              연도는 자료 제목을 기준으로 보완한 후보입니다. 날짜를 확인한 뒤
              저장하세요.
            </p>
          )}
          <p className="muted">
            {selected.document_title}
            {selected.source_changed
              ? ' · 원문이 새 버전으로 변경되었습니다.'
              : ''}
            {!selected.source_available
              ? ' · 원문이 휴지통에 있거나 삭제되었습니다.'
              : ''}
          </p>
          <div className="row wrap">
            <Button
              disabled={!selected.source_available}
              onClick={() => go(citationPath(selected))}
            >
              근거 원문 열기
            </Button>
            <Button
              primary
              disabled={
                action.busy ||
                !title.trim() ||
                !date ||
                !selected.source_available
              }
              onClick={() => save('saved')}
            >
              일정 저장
            </Button>
            <Button disabled={action.busy} onClick={() => save('dismissed')}>
              {selected.state === 'saved' ? '일정 숨기기' : '후보 제외'}
            </Button>
          </div>
          {action.error && <Notice error>{action.error}</Notice>}
        </section>
      )}
    </div>
  );
}
