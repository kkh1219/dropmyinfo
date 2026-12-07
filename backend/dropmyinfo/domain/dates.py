"""Explicit source dates only. No year, time or intent is invented."""
from datetime import date
import hashlib
import re

EXTRACTOR_VERSION = 2

DATE = re.compile(r'(?<!\d)(20\d{2}|19\d{2})\s*(?:년\s*|[-./]\s*)(\d{1,2})\s*(?:월\s*|[-./]\s*)(\d{1,2})(?:\s*일)?(?!\d)')
EVENT = re.compile(r'일정|마감|기한|행사|회의|발표|시험|면접|예약|모임|제출|개강|종강|세미나|기념일|만료|납부|공연|교육')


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


def extract_dates(document):
    result = []
    blocks = document.get('blocks') or [{'id': 'b1', 'text': document.get('search_text', ''), 'locator': {}}]
    for block in blocks:
        for sentence in re.split(r'(?<=[.!?。])\s+|\n', block.get('text', '')[:1_000_000]):
            for match in DATE.finditer(sentence):
                quote = sentence[max(0, match.start()-100):match.end()+140].strip()
                if not EVENT.search(quote) or cancelled_clause(sentence, match):
                    continue
                try:
                    day = date(*map(int, match.groups())).isoformat()
                except ValueError:
                    continue
                identity = '|'.join([document['id'], document['revision_id'], block['id'], day, str(match.start()), sentence[:400]])
                title = (sentence[:match.start()] + sentence[match.end():]).strip(' .,:;-')[:120] or document['title']
                result.append({'id': hashlib.sha256(identity.encode()).hexdigest()[:32], 'date': day, 'title': title,
                               'document_id': document['id'], 'revision_id': document['revision_id'], 'document_title': document['title'],
                               'block_id': block['id'], 'locator': block.get('locator', {}), 'quote': quote,
                               'state': 'candidate', 'origin': 'explicit-source-date'})
                if len(result) >= 200:
                    return result
    return result
