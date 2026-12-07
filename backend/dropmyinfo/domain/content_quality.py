"""Source-based classification hints. Pure functions, never external I/O."""
import re
import unicodedata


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
