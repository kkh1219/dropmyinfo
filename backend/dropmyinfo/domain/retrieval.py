"""Pure source-passage selection; no inference, HTML or external I/O."""
import re
import math


def is_question(query):
    return bool(re.search(r'[?？]|뭐야|뭔가|뭔지|무엇|이란|알려|설명|어떻게|왜\b|\b(?:what|why|how|explain)\b',query,re.I))


def passages(text):
    return [part.strip() for part in re.split(r'\n\s*[▪•●]\s*|(?<=[.!?。])\s+|\n\s*\n',text) if part.strip()]


def term_pattern(term):
    pattern=re.escape(term.casefold())
    return r'(?<![a-z0-9])'+pattern+r'(?![a-z0-9])' if re.fullmatch(r'[a-z0-9 .+#-]+',term,re.I) else pattern


def term_weights(blocks,terms):
    """Repeated book/section names should not overwhelm the requested concept."""
    return {t:1+math.log((len(blocks)+1)/(1+sum(bool(re.search(term_pattern(t),b['text'].casefold())) for b in blocks))) for t in terms if t}


def passage_score(text,terms,weights=None):
    folded=text.casefold();found=[t for t in terms if t and re.search(term_pattern(t),folded)]
    if not found:return 0
    definition=any(re.search(re.escape(t)+r'\s*(?:\([^)]{0,100}\))?\s*(?:은|는|이란|란|:|means|is\b)',folded) for t in found)
    score=100*sum((weights or {}).get(t,1) for t in set(found))+min(5,sum(len(re.findall(term_pattern(t),folded)) for t in set(found)))+25*definition
    if re.search(r'학습\s*목표|목차|이해할\s*수|설명할\s*수|비교할\s*수|학습한다',text):score*=.2
    return score


def excerpt(text,terms,limit=600,weights=None):
    units=passages(text)
    if not units:return {'text':'','parts':[],'score':0}
    scored=[(passage_score(unit,terms,weights),-i,unit) for i,unit in enumerate(units)]
    score,_,best=max(scored)
    if score:
        positions=[best.casefold().find(t) for t in terms if t in best.casefold()]
        start=max(0,min(positions)-60) if positions else 0
        best=best[start:start+limit]
    else:best=units[0][:limit]
    return {'text':best,'parts':[{'text':best,'strong':bool(score)}],'score':score}


def document_excerpt(blocks,terms,fallback=''):
    weights=term_weights(blocks,terms)
    ranked=[(excerpt(b['text'],terms,weights=weights),b) for b in blocks]
    if not ranked:return excerpt(fallback,terms),None
    return max(ranked,key=lambda item:item[0]['score'])


def evidence_excerpt(text,terms,limit=4000,weights=None):
    """Keep complete short instructions; focus long sources around a real match."""
    if len(text)<=limit:return text
    best=excerpt(text,terms,limit,weights)['text']
    position=text.find(best) if best else 0
    start=max(0,position-300)
    return text[start:start+limit]


def specific_identifier_match(document,groups):
    """Named terms and explicit protocol versions must occur in the source."""
    explicit=[g for g in groups if any(re.fullmatch(r'\d+(?:\.\d+)+|\d+[- ]?(?:rtt|way)|[a-z][a-z0-9+#-]+',t) and t not in {'and','or','vs','versus','of','in','for','with','from','to','does'} for t in g)]
    text=(document['title']+' '+document.get('search_text','')).casefold()
    return all(any(re.search(term_pattern(t),text) for t in group) for group in explicit)


def coherent_literal(document,groups,topic_names=(),window=800):
    """Require a shared local context, while allowing adjacent short paragraphs."""
    required=max(1,(len(groups)*3+4)//5)
    if required<2:return True
    def fits(text):
        hits=[]
        for i,group in enumerate(groups):
            for term in group:
                hits.extend((m.start(),i) for m in re.finditer(term_pattern(term),text.casefold()))
        hits.sort();counts={};left=0
        for position,group in hits:
            counts[group]=counts.get(group,0)+1
            while position-hits[left][0]>window:
                old=hits[left][1];counts[old]-=1
                if not counts[old]:del counts[old]
                left+=1
            if len(counts)>=required:return True
        return False
    return any(fits(text) for text in [document['title'],*topic_names,'\n\n'.join(b['text'] for b in document['blocks'])])


def specific_category_match(document,groups):
    """A broad shelf term must not replace a named subject, including vector hits."""
    category={'요리','레시피','조리법'}
    if not any(category.intersection(group) for group in groups):return True
    subjects=[group for group in groups if not category.intersection(group) and not set(group).issubset({'재료','분량','조리','순서','시간','비율','양념장'})]
    text=(document['title']+' '+document.get('search_text','')).casefold()
    return all(any(term in text for term in group) for group in subjects)


def interpretations(query,documents):
    """Source-supported senses only; no invented glossary or inference request."""
    import hashlib
    from dropmyinfo.domain.rules import query_concepts
    concepts=query_concepts(query)
    if len(concepts)!=1 or len(concepts[0])!=1:return []
    term=concepts[0][0]
    if not re.fullmatch(r'[a-z]{2,8}',term):return []
    groups={}
    def include(code,label,document,block):
        if term!='css':
            from difflib import SequenceMatcher
            code=next((existing for existing in groups if SequenceMatcher(None,existing,code).ratio()>=.85),code)
        group=groups.setdefault(code,{'id':hashlib.sha256((term+':'+code).encode()).hexdigest()[:16],'label':label,'document_ids':[],'block_refs':[],'eligible_document_ids':[],'eligible_count':0,'snippet':block['text'][:280]})
        if document['id'] not in group['document_ids']:group['document_ids'].append(document['id'])
        if document.get('ai_allowed') and document['id'] not in group['eligible_document_ids']:
            group['eligible_document_ids'].append(document['id']);group['eligible_count']=len(group['eligible_document_ids'])
        ref={'document_id':document['id'],'revision_id':document['revision_id'],'block_id':block['id']}
        if ref not in group['block_refs']:group['block_refs'].append(ref)
    for document in documents:
        for block in document.get('blocks',[]):
            text=block['text']
            if not re.search(r'(?<![a-z0-9])'+re.escape(term)+r'(?![a-z0-9])',text,re.I):continue
            if term=='css':
                if re.search(r'스타일|디자인|\bstyle\b|cascading',text,re.I):include('web','웹 문서 디자인',document,block)
                if re.search(r'cluster\s*synchronization\s*service|클러스터\s*노드',text,re.I):include('cluster','데이터베이스 클러스터 관리',document,block)
            else:
                patterns=[rf'\b{term}\s*\(([A-Za-z][A-Za-z -]{{5,90}})\)',rf'([A-Z][A-Za-z]+(?:[ \t]+[A-Z][A-Za-z]+){{1,7}})\s*\(\s*{term}\s*\)']
                for pattern in patterns:
                    for match in re.finditer(pattern,text,re.I):
                        label=match[1].strip()
                        words=re.findall(r'[A-Z]+(?![a-z])|[A-Z]?[a-z]+',label)
                        if ''.join(word[0].casefold() for word in words)!=term:continue
                        code=re.sub(r'[^a-z]','',label.casefold())
                        if len(code)>len(term):include(code,label,document,block)
    return sorted(groups.values(),key=lambda g:g['id']) if len(groups)>1 else []
