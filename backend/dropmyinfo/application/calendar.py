from datetime import datetime, timezone
import re
from dropmyinfo.domain.rules import AppError
from dropmyinfo.domain.dates import extract_dates, schedule_window, EXTRACTOR_VERSION
from dropmyinfo.ports.contracts import Repository

KEY = 'calendar-state:v1'


class CalendarService:
    def __init__(self, repo: Repository, clock=None):
        self.repo = repo
        self.clock = clock or (lambda: datetime.now(timezone.utc))

    def _state(self, repo=None):
        value = (repo or self.repo).kv_get(KEY, {'schema_version': 1, 'version': 1, 'items': {}})
        if value.get('schema_version') != 1:
            raise AppError('CALENDAR_VERSION', '지원하지 않는 일정 데이터 버전입니다.', 409)
        return value

    def search(self,query,today):
        window=schedule_window(query,today)
        if not window:return None
        start,end=window
        months=list(dict.fromkeys([start.strftime('%Y-%m'),end.strftime('%Y-%m')]))
        from dropmyinfo.domain.rules import query_concepts
        groups=[g for g in query_concepts(query) if not set(g).intersection({'오늘','내일','모레','이번','다음','지난','주','이번주','다음주','지난주','일정'})]
        items=[];version=self._state()['version']
        for month in months:
            result=self.month(month)
            if result['version']!=version:raise AppError('SOURCE_CHANGED','일정이 바뀌었습니다. 다시 검색하세요.',409)
            for item in result['items']:
                if not item['source_available'] or item['source_changed'] or not start.isoformat()<=item['date']<=end.isoformat():continue
                text=(item['title']+' '+item['document_title']+' '+item['quote']).casefold()
                if all(any(term in text for term in group) for group in groups):items.append(item)
        return {'items':items,'version':version,'start':start.isoformat(),'end':end.isoformat()}

    def _index(self, meta):
        key = 'calendar-index:v1:' + meta['id']
        value = self.repo.kv_get(key, {})
        if value.get('extractor_version') == EXTRACTOR_VERSION and value.get('revision_id') == meta['revision_id'] and value.get('document_version') == meta['version']:
            return value
        document = self.repo.get('documents', meta['id'])
        if not document or document['deleted_at']:
            return {'items': []}
        value = {'schema_version': 1, 'extractor_version': EXTRACTOR_VERSION, 'revision_id': document['revision_id'], 'document_version': document['version'], 'items': extract_dates(document)}
        self.repo.kv_set(key, value)
        return value

    def month(self, month, include_hidden=False):
        try:
            if not isinstance(month, str) or not re.fullmatch(r'\d{4}-\d{2}', month):
                raise ValueError()
            datetime.strptime(month, '%Y-%m')
        except ValueError:
            raise AppError('INVALID_MONTH', '월은 YYYY-MM 형식으로 선택하세요.', 422)
        state = self._state()
        metadata = self.repo.document_metadata()
        indexes = self.repo.kv_get_many(['calendar-index:v1:' + m['id'] for m in metadata if m.get('search_text')])
        sources = {m['id']: m for m in metadata}
        candidates = []
        pending = 0
        new_indexes = 0
        for meta in metadata:
            if not meta.get('search_text'):
                pending += 1
                continue
            cached = indexes.get('calendar-index:v1:' + meta['id'], {})
            changed = cached.get('extractor_version') != EXTRACTOR_VERSION or cached.get('revision_id') != meta['revision_id'] or cached.get('document_version') != meta['version']
            if changed and new_indexes >= 200:
                pending += 1
                continue
            if changed:
                new_indexes += 1
                cached = self._index(meta)
            candidates.extend(x for x in cached.get('items', []) if x['id'] not in state['items'])
        items = candidates + [x for x in state['items'].values() if x['state'] == 'saved' or include_hidden]
        visible = []
        for entry in items:
            if not entry['date'].startswith(month):
                continue
            source = sources.get(entry['document_id'])
            visible.append({**entry, 'document_title': source['title'] if source else entry['document_title'],
                            'source_available': bool(source), 'source_changed': bool(source and source['revision_id'] != entry['revision_id'])})
        return {'month': month, 'schema_version': 1, 'version': state['version'], 'items': sorted(visible, key=lambda x: (x['date'], x['id'])), 'pending_count': pending}

    def save(self, body):
        if body.get('state') not in {'saved', 'dismissed'}:
            raise AppError('INVALID_CALENDAR_STATE', status=422)
        document = self.repo.get('documents', body.get('document_id', ''))
        if not document or document['deleted_at']:
            raise AppError('NOT_FOUND', '일정의 원문을 찾을 수 없습니다.', 404)
        candidate = next((x for x in self._index(document)['items'] if x['id'] == body.get('candidate_id')), None)
        if not candidate:
            prior = self._state()['items'].get(body.get('candidate_id'))
            candidate = prior if prior and prior['document_id'] == document['id'] else None
        if not candidate:
            raise AppError('SOURCE_CHANGED', '원문이 바뀌었습니다. 일정을 다시 확인하세요.', 409)
        title = body.get('title', candidate['title'])
        day = body.get('date', candidate['date'])
        if not isinstance(title, str) or not title.strip() or len(title) > 200:
            raise AppError('INVALID_TITLE', '일정 이름은 1~200자로 입력하세요.', 422)
        try:
            if not isinstance(day, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', day):
                raise ValueError()
            datetime.strptime(day, '%Y-%m-%d')
        except ValueError:
            raise AppError('INVALID_DATE', '유효한 날짜를 선택하세요.', 422)
        with self.repo.transaction() as tx:
            tx.advisory(KEY)
            current = self._state(tx)
            if type(body.get('expected_version')) is not int or body['expected_version'] != current['version']:
                raise AppError('VERSION_CONFLICT', '다른 기기에서 일정이 바뀌었습니다. 새로 확인하세요.', 409, current_version=current['version'])
            source = tx.get('documents', document['id'], lock=True)
            if not source or source['deleted_at'] or source['revision_id'] != document['revision_id']:
                raise AppError('SOURCE_CHANGED', '원문이 바뀌었습니다. 일정을 다시 확인하세요.', 409)
            entry = {**candidate, 'title': title.strip(), 'date': day, 'state': body['state'], 'updated_at': self.clock().isoformat()}
            current = {**current, 'version': current['version'] + 1, 'items': {**current['items'], entry['id']: entry}}
            tx.kv_set(KEY, current)
            tx.emit('calendar.changed', document['id'])
        return {'version': current['version'], 'entry': entry}
