"""Pure source-passage selection; no inference, HTML or external I/O."""
import re


def is_question(query):
    return bool(re.search(r'[?？]|뭐야|뭔가|뭔지|무엇|이란|알려|설명|어떻게|왜\b|\b(?:what|why|how|explain)\b',query,re.I))


def passages(text):
    return [part.strip() for part in re.split(r'\n\s*[▪•●]\s*|(?<=[.!?。])\s+|\n\s*\n',text) if part.strip()]


def passage_score(text,terms):
    folded=text.casefold();found=[t for t in terms if t and t in folded]
    if not found:return 0
    definition=any(re.search(re.escape(t)+r'\s*(?:\([^)]{0,100}\))?\s*(?:은|는|이란|란|:|means|is\b)',folded) for t in found)
    return 10*len(set(found))+min(5,sum(folded.count(t) for t in set(found)))+25*definition


def excerpt(text,terms,limit=600):
    units=passages(text)
    if not units:return {'text':'','parts':[],'score':0}
    scored=[(passage_score(unit,terms),-i,unit) for i,unit in enumerate(units)]
    score,_,best=max(scored)
    if score:
        positions=[best.casefold().find(t) for t in terms if t in best.casefold()]
        start=max(0,min(positions)-60) if positions else 0
        best=best[start:start+limit]
    else:best=units[0][:limit]
    return {'text':best,'parts':[{'text':best,'strong':bool(score)}],'score':score}


def document_excerpt(blocks,terms,fallback=''):
    ranked=[(excerpt(b['text'],terms),b) for b in blocks]
    if not ranked:return excerpt(fallback,terms),None
    return max(ranked,key=lambda item:item[0]['score'])


def evidence_excerpt(text,terms,limit=4000):
    """Keep complete short instructions; focus long sources around a real match."""
    if len(text)<=limit:return text
    best=excerpt(text,terms,limit)['text']
    position=text.find(best) if best else 0
    start=max(0,position-300)
    return text[start:start+limit]
