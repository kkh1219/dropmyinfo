"""Source-based classification hints. Pure functions, never external I/O."""
import re
import unicodedata


def notice_summary(summary,title,text):
    """Preserve missing explicit notice facts verbatim; never invent a date."""
    from dropmyinfo.domain.dates import DATE,notice_header
    if not re.search(r'공지|안내|시험|(?:기말|중간)고사|일정',title):return summary,[]
    if not notice_header(title) and not any(notice_header(line) for line in text.splitlines() if len(line)<120):return summary,[]
    summary_dates={tuple(map(int,m.groups())) for m in DATE.finditer(summary)}
    additions=[]
    for raw in text.splitlines():
        line=re.sub(r'^\s*[-*•▪]\s*','',raw).strip()
        if not line or len(line)>240:continue
        match=re.match(r'(일시|시험일|고사일|장소)\s*[:：]\s*(.+)',line)
        missing=False
        if match and match[1]!='장소':
            dates={tuple(map(int,m.groups())) for m in DATE.finditer(match[2])}
            missing=bool(dates-summary_dates)
        elif match:missing=re.sub(r'\s+','',match[2]) not in re.sub(r'\s+','',summary)
        elif '오픈북' in line:missing='오픈북' not in summary
        if missing and line not in additions:additions.append(line)
        if len(additions)>=4:break
    return (' · '.join(additions)+'\n'+summary if additions else summary),additions


def source_topic(title, text):
    title=unicodedata.normalize('NFKC',title).casefold()
    text=unicodedata.normalize('NFKC',text).casefold()
    if re.search(r'정보\s*보안|애플리케이션\s*보안|데이터베이스\s*(?:환경\s*)?보안|데이터\s*암호화|사용자\s*접근\s*제어|데이터베이스\s*감사',title):return '정보보안'
    if re.search(r'웹\s*(?:프로그래밍|개발)|자바\s*웹',title):return '웹 프로그래밍'
    web_words=sum(bool(re.search(pattern,text)) for pattern in [r'\bhtml\b',r'\bcss\b',r'\bjavascript\b|자바스크립트',r'\bjsp\b',r'서블릿|\bservlet\b',r'톰캣|\btomcat\b'])
    if web_words>=3:return '웹 프로그래밍'
    if re.search(r'레시피|조리법',title) and (len(text)<200 or ('재료' in text and re.search(r'조리|볶|끓|굽|썰',text))):return '레시피'
    if '재료' in text and '조리 순서' in text:return '레시피'
    return None


def recipe_summary(summary):
    """Remove clearly unrelated commercial sentences from the derived summary only.

    Brand names, ingredients, food safety and ordinary cooking tools are retained.
    Full original text still reaches the model and remains in source storage.
    """
    sentences=[x.strip() for x in re.split(r'(?<=[.!?。])\s+|\n+',summary) if x.strip()]
    kept=[];omitted=0
    for sentence in sentences:
        commercial=bool(re.search(r'협찬|체험단|원고료|구매\s*링크|할인\s*코드|제품\s*제공',sentence))
        waste=bool(re.search(r'(?:음식물|찌꺼기).*?(?:처리기|분쇄|가루|전원\s*버튼|표시선)',sentence))
        if commercial or waste:omitted+=1
        else:kept.append(sentence)
    return ' '.join(kept),omitted


def recipe_servings(summary,text):
    """Check explicit portions against the source; never rescale ingredients."""
    pattern=r'(?<![\d~～–-])(\d{1,3})\s*인분(?!\s*(?:당|에))'
    counts=sorted(set(re.findall(pattern,text)),key=int)
    if len(counts)==1:
        wrong=sorted(set(re.findall(pattern,summary))-set(counts),key=int)
        if wrong:
            corrected=re.sub(pattern,lambda m:counts[0]+'인분' if m[1] in wrong else m[0],summary)
            return corrected,[{'kind':'serving-count-correction','values':counts,'previous_values':wrong,'message':'원문에 명시된 '+counts[0]+'인분으로 요약 표기를 보정했습니다. 재료의 양은 환산하지 않았습니다.'}]
    if len(counts)<2:return summary,[]
    warning='[분량 확인 필요] 원문에 '+'·'.join(n+'인분' for n in counts)+' 표기가 함께 있습니다. 기준 인분은 원문을 확인하세요.'
    conflicts=[{'kind':'serving-count','values':counts,'message':warning}]
    if summary.startswith(warning):return summary,conflicts
    # Remove only an asserted portion count from the derived summary. Ingredient
    # amounts and timing stay exactly as generated; there is no conversion.
    cleaned=re.sub(r'(?<!\d)(?:'+'|'.join(map(re.escape,counts))+r')\s*인분(?:\s*기준)?\s*','',summary)
    return warning+' '+cleaned,conflicts
