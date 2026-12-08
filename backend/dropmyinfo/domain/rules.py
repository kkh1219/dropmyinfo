from urllib.parse import urlsplit
import re
import unicodedata
from dropmyinfo.domain.content_quality import source_topic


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
    if topic:=source_topic(text[:200],text):return [topic]
    if re.search(r'레시피|조리법',text):return ['레시피']
    if re.search(r'정보\s*보안|기밀성|취약점|심층\s*방어',text):return ['정보보안']
    rules={'브랜딩':['브랜드','브랜딩','캠페인','마케팅','로고','팝업'], '회사':['회사','프로젝트','회의','제안서','견적','매출'], '학교':['학교','강의','논문','장학금','수업','과제'], '생활':['계약','전세','보증금','보험','여행','이사','영수증'], '아이디어':['아이디어','생각','메모','회고']}
    return [topic for topic,words in rules.items() if any(w in text for w in words)][:1]


def ai_permission(allowed, granted, cost_policy):
    return bool(allowed and granted and cost_policy=='VERIFIED_PLAN_ONLY')


def rrf(rankings):
    scores={}
    for ranking in rankings:
        for i,key in enumerate(dict.fromkeys(ranking)):
            scores[key]=scores.get(key,0)+1/(60+i+1)
    return sorted(scores,key=lambda k:(-scores[k],k))


def query_concepts(query):
    query=unicodedata.normalize('NFKC',query).casefold()
    query=re.sub(r'\b(\d+)\s*[- ]?\s*(rtt|way)\b',r'\1-\2',query)
    stop={'찾아줘','찾아주세요','보여줘','보여주세요','알려줘','저장한','저장했던','관련','관련된','자료','내용','지난번','지난번에','했던','아까','내가','내','좀','대한','대해','뭐야','뭔가요','뭔지','무엇','무엇인가','무엇인가요','뜻','설명','설명해줘','설명해주세요','알려주세요','요약','요약해줘','정리해줘','근거','무슨','내용인가','what','why','how','is','are','the','explain','please','이','가','을','를','은','는','의','에','와','과','뭐','것','수','몇'}
    synonyms=[('요리','레시피','조리법'),('브랜드','브랜딩','캠페인','마케팅'),('계약','전세','임대차','특약'),('회의','회의록'),('매출','판매','수익'),('정보보안','정보 보안'),('인젝션','sql 삽입','sql삽입','injection'),('시험','고사')]
    groups=[]
    for word in re.findall(r'\d+(?:\.\d+)+|\d+-(?:rtt|way)|[\w가-힣]+',query):
        if word in stop:continue
        # These nouns end in 의; it is part of the subject, not a particle.
        nouns={'회의','강의','정의','주의','동의','질의','건의','문의','합의','심의','항의'}
        stem=word if word in nouns else re.sub(r'(에서는|으로는|에서|으로|이란|란|의|를|을|은|는)$','',word)
        if re.fullmatch(r'[a-z0-9]+[이가과와]',stem) or (len(stem)>2 and stem[-1:] in '이가과와'):stem=stem[:-1]
        word=stem if stem else word
        if word in stop or not word:continue
        group=next((list(g) for g in synonyms if word in g),[word])
        if re.fullmatch(r'\d+-(?:rtt|way)',word):group=[word,word.replace('-',' '),word.replace('-','')]
        if group not in groups:groups.append(group)
    # Keep the requested subject; format words must not retrieve every recipe.
    request_groups={'법','언제','언제야','어디','조리','순서','방법','어떻게','만드는','만드','만들어','하는','뜻','무엇인지','차이','차이점','비교'}
    if any(re.search(r'시험|고사',word) for group in groups for word in group):request_groups.update({'일정','일시','날짜','시간','장소','범위'})
    substantive=[g for g in groups if not all(word in request_groups for word in g)]
    return (substantive or groups)[:24]


def query_terms(query):
    return list(dict.fromkeys(word for group in query_concepts(query) for word in group)) or [query.strip().casefold()]


def representative_topics(names,title='',text=''):
    """Automatic classification uses one reusable shelf; manual choices stay separate."""
    if topic:=source_topic(title,text):return [topic]
    candidates=[]
    for name in names:
        name=safe_title(name)[:30]
        if re.search(r'레시피|조리법',name):return ['레시피']
        if re.search(r'정보\s*보안|보안\s*위험|기밀성|취약점|심층\s*방어',name):return ['정보보안']
        if re.search(r'웹\s*(?:프로그래밍|개발)|자바\s*웹',name):return ['웹 프로그래밍']
        if name:candidates.append(name)
    return candidates[:1]
