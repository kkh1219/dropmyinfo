from urllib.parse import urlsplit
import re
import unicodedata


class AppError(Exception):
    def __init__(self, code, message='', status=400, **details):
        super().__init__(code)
        self.code,self.message,self.status,self.details=code,message or code,status,details


def check_version(actual, expected):
    if actual!=expected:
        raise AppError('VERSION_CONFLICT','다른 기기에서 변경했습니다. 내 초안을 유지하고 최신 내용과 비교하세요.',409,current_version=actual)


def validate_capture(kind, content):
    if kind not in {'text','url'} or not content.strip():
        raise AppError('EMPTY_CAPTURE','저장할 내용을 입력하세요.',422)
    if len(content)>250000:raise AppError('TEXT_TOO_LONG','텍스트는 25만 자 이내로 저장하세요.',413)
    if kind=='url':
        u=urlsplit(content)
        if u.scheme not in {'http','https'} or not u.hostname or u.username or u.password or len(content)>8192:
            raise AppError('INVALID_URL','http 또는 https 주소 하나를 입력하세요.',422)


def safe_title(value):
    value=unicodedata.normalize('NFC',str(value)).replace('\\','／').replace('/','／')
    return re.sub(r'[\x00-\x1f\x7f]','',value).strip()[:200] or '제목 없는 자료'


def classify_topics(text):
    rules={'브랜딩':['브랜드','브랜딩','캠페인','마케팅','로고','팝업'], '회사':['회사','프로젝트','회의','제안서','견적','매출'], '학교':['학교','강의','논문','장학금','수업','과제'], '생활':['계약','전세','보증금','보험','여행','이사','영수증'], '아이디어':['아이디어','생각','메모','회고']}
    return [topic for topic,words in rules.items() if any(w in text for w in words)]


def ai_permission(allowed, granted, cost_policy):
    return bool(allowed and granted and cost_policy=='VERIFIED_PLAN_ONLY')


def rrf(rankings):
    scores={}
    for ranking in rankings:
        for i,key in enumerate(dict.fromkeys(ranking)):
            scores[key]=scores.get(key,0)+1/(60+i+1)
    return sorted(scores,key=lambda k:(-scores[k],k))


def query_terms(query):
    query=unicodedata.normalize('NFKC',query).casefold()
    cleaned=re.sub(r'(찾아줘|보여줘|저장한|지난번|관련된|자료|지난번에|했던)',' ',query)
    words=[re.sub(r'(에서|으로|했던|의|를|을|은|는)$','',x) for x in re.findall(r'[\w가-힣]+',cleaned)]
    words=[x for x in words if len(x)>=2]
    synonyms=[('브랜드','브랜딩','캠페인','마케팅'),('계약','전세','임대차','특약'),('회의','회의록','결정'),('매출','판매','수익')]
    extra=[w for group in synonyms if any(w in query for w in group) for w in group]
    return list(dict.fromkeys(words+extra))[:24] or [query.strip()]
