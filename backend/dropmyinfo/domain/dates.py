"""Explicit source dates only. No year, time or intent is invented."""
from datetime import date, timedelta
import hashlib
import re

EXTRACTOR_VERSION = 6

DATE = re.compile(r'(?<!\d)(20\d{2}|19\d{2})\s*(?:년\s*|[-./]\s*)(\d{1,2})\s*(?:월\s*|[-./]\s*)(\d{1,2})(?:\s*일)?(?!\d)')
EVENT = re.compile(r'일정|마감|기한|행사|회의|발표|시험|(?:기말|중간)고사|면접|예약|모임|제출|개강|종강|세미나|기념일|만료|납부|공연|교육|알바|아르바이트|대타|근무|출근|퇴근|약속|생일|진료|검진')
MONTH_DAY = re.compile(r'(?<![\d.])(\d{1,2})\s*(?:월\s*|[./-]\s*)(\d{1,2})(?:\s*일)?(?!\d)')
DATE_LABEL = re.compile(r'^\s*[-*•▪]?\s*(?:일시|일정|시험일|고사일|날짜|마감|기한)\s*[:：]')


def explicit_title_year(title):
    years=set(re.findall(r'(?<!\d)((?:19|20)\d{2})\s*년',title))
    return int(next(iter(years))) if len(years)==1 else None


def notice_header(value):
    value=value.strip(' \t[]【】').replace('_',' ')
    if len(value)>120 or re.search(r'취소|철회|무산',value):return None
    return value if EVENT.search(value) and re.search(r'공지|안내|시험|(?:기말|중간)고사',value) else None


def notice_text(text,title):
    """Only labelled date lines may inherit a short, explicit notice heading."""
    header=notice_header(title);lines=[];context={}
    for line in text.splitlines():
        stripped=line.strip()
        if len(stripped)<=120 and re.fullmatch(r'[\[【]?.*(?:공지|안내)[\]】]?',stripped):header=notice_header(stripped)
        if header and (DATE.search(line) or explicit_title_year(title) and MONTH_DAY.search(line)) and DATE_LABEL.match(line):
            line=header+' · '+line.strip();context[line]=header
        lines.append(line)
    return '\n'.join(lines),context


def schedule_window(query,today):
    """Explicit relative calendar requests, resolved against the caller's local date."""
    if not EVENT.search(query):return None
    q=re.sub(r'\s+','',query)
    for word,offset in [('오늘',0),('내일',1),('모레',2)]:
        if word in q:
            day=today+timedelta(days=offset);return day,day
    monday=today-timedelta(days=today.weekday())
    for word,offset in [('이번주',0),('다음주',7),('지난주',-7)]:
        if word in q:
            start=monday+timedelta(days=offset);return start,start+timedelta(days=6)
    return None


# Only explicit cancellation assertions, not possibility, requests or negation.
CANCELLED = re.compile(r'(?:취소|철회|무산)\s*(?:된|되었|됐|됨|함|했습니다|합니다|확정|완료|[.!?。]?\s*$)')
CLAUSE = re.compile(r'[,;，]|지만|그러나|대신')


def cancelled_clause(sentence, match):
    start, end = 0, len(sentence)
    for boundary in CLAUSE.finditer(sentence):
        if boundary.end() <= match.start():start = boundary.end()
        elif boundary.start() >= match.end():
            end = boundary.start();break
    return bool(CANCELLED.search(sentence[start:end].strip()))


def personal_date_note(document,sentence):
    """A short user-entered date note can be a candidate without a keyword.

    Keep this separate from extracted articles/slides and obvious dated facts.
    It creates an unconfirmed candidate, never an inferred date or saved event.
    """
    if document.get('source_type')!='text' or len(sentence.strip())>200 or len(document.get('search_text',''))>2000:return False
    description=DATE.sub('',sentence).strip(' \t.-:;·•')
    if re.search(r'작성일|수정일|발행일|발급일|기준일|매출|통계|측정|버전|데이터|로그|예시|예제',description):return False
    return bool(re.search(r'[가-힣A-Za-z]{2}',description))


def extract_dates(document):
    result = []
    blocks = document.get('blocks') or [{'id': 'b1', 'text': document.get('search_text', ''), 'locator': {}}]
    for block in calendar_blocks(blocks):
        text,notice_context=notice_text(block.get('text','')[:1_000_000],document['title'])
        for sentence in sentences(text):
            matches=[(m,tuple(map(int,m.groups())),False) for m in DATE.finditer(sentence)]
            year=explicit_title_year(document['title']) if sentence in notice_context else None
            if year:
                matches.extend((m,(year,*map(int,m.groups())),True) for m in MONTH_DAY.finditer(sentence) if not any(m.start()<full.end() and full.start()<m.end() for full,_,_ in matches))
            matches.sort(key=lambda row:row[0].start())
            for index,(match,parts,title_year) in enumerate(matches):
                quote = sentence[max(0, match.start()-100):match.end()+140].strip()
                later=matches[index+1][0] if index+1<len(matches) else None
                personal=not EVENT.search(quote) and personal_date_note(document,sentence)
                if not (EVENT.search(quote) or personal) or cancelled_clause(sentence, match) or superseded(sentence,match,later):
                    continue
                try:
                    day = date(*parts).isoformat()
                except ValueError:
                    continue
                identity = '|'.join([document['id'], document['revision_id'], block['id'], day, str(match.start()), sentence[:400]])
                title = document['title'] if title_year else notice_context.get(sentence) or block.get('candidate_title') or event_title(sentence,match,document['title'])
                result.append({'id': hashlib.sha256(identity.encode()).hexdigest()[:32], 'date': day, 'title': title,
                               'document_id': document['id'], 'revision_id': document['revision_id'], 'document_title': document['title'],
                               'block_id': block['id'], 'locator': block.get('locator', {}), 'quote': quote,
                               'state': 'candidate', 'origin': 'explicit-source-date'})
                if block.get('context_kind'):result[-1].update(context_kind=block['context_kind'],context_block_ids=block['context_block_ids'])
                if sentence in notice_context:result[-1].update(context_kind='notice-header',context_block_ids=[block['id']])
                if title_year:result[-1].update(year_basis='document-title',year_evidence=document['title'])
                if personal:result[-1].update(context_kind='personal-date-note',context_block_ids=[block['id']])
                if len(result) >= 200:
                    return result
    return result


def sentences(text):
    # A dot followed by a space can be part of a Korean date, not a sentence end.
    protected=[]
    for match in sorted([*DATE.finditer(text),*MONTH_DAY.finditer(text)],key=lambda m:m.start()):
        end=match.end()
        if '.' in match[0] and text[end:end+1]=='.':end+=1
        protected.append((match.start(),end))
    cursor=0;index=0
    for boundary in re.finditer(r'(?<=[.!?。])\s+|\n',text):
        position=boundary.start() if '\n' in boundary[0] else boundary.start()-1
        while index<len(protected) and protected[index][1]<=position:index+=1
        if index<len(protected) and protected[index][0]<=position<protected[index][1]:continue
        yield text[cursor:boundary.start()]
        cursor=boundary.end()
    yield text[cursor:]


def superseded(sentence,match,later=None):
    """Only an explicit old-date → new-date change supersedes the old date."""
    later=later or DATE.search(sentence,match.end())
    if not later:return False
    between=sentence[match.end():later.start()]
    after=sentence[later.end():later.end()+35]
    return not re.search(r'[,;，]',between) and bool(re.search(r'에서|→|->',between)) and bool(re.search(r'(?:로|으로)?\s*(?:변경|연기|조정)',after))


def calendar_blocks(blocks):
    """Table date cells may use event context from their own row, never another row."""
    rows={};positions={}
    for block in blocks:
        loc=block.get('locator',{});cell=re.fullmatch(r'([A-Z]+)([1-9]\d*)',loc.get('cell_range',''))
        if not loc.get('sheet') or not cell:continue
        key=(loc['sheet'],int(cell[2]));rows.setdefault(key,[]).append(block);positions[block['id']]=(key,cell[1])
    labels={}
    for (sheet,row),cells in rows.items():
        if row!=1:continue
        recognised=sum(bool(re.fullmatch(r'일정명?|날짜|일자|마감|기한|시간|시각|장소|상태|제목|내용|이름|이벤트',c['text'].strip())) for c in cells)
        if recognised>=2:
            for cell in cells:
                col=positions[cell['id']][1];labels[(sheet,col)]=cell['text'].strip()[:30]
    for block in blocks:
        if block['id'] not in positions or not DATE.search(block['text']):yield block;continue
        key,_=positions[block['id']];others=[];refs=[block['id']]
        for cell in rows[key][:50]:
            if cell['id']==block['id'] or DATE.search(cell['text']):continue
            label=labels.get((key[0],positions[cell['id']][1]),'')
            others.append((label+': ' if label else '')+cell['text']);refs.append(cell['id'])
        names=[cell['text'].strip() for cell in rows[key] if labels.get((key[0],positions[cell['id']][1])) in {'일정명','일정','제목','이벤트'} and not DATE.search(cell['text'])]
        if others:yield {**block,'text':block['text']+' · '+' · '.join(others),'context_kind':'table-row','context_block_ids':refs,**({'candidate_title':names[0][:120]} if names else {})}
        else:yield block


def event_title(sentence,match,fallback):
    prefix=sentence[:match.start()]
    previous=DATE.search(prefix)
    if previous and superseded(sentence,previous):prefix=prefix[:previous.start()]
    prefix=re.split(r'[,;，]',prefix)[-1].strip(' .,:;-')
    if EVENT.search(prefix):return re.sub(r'(?:은|는|이|가)$','',prefix).strip()[:120] or fallback
    return (sentence[:match.start()]+sentence[match.end():]).strip(' .,:;-')[:120] or fallback
