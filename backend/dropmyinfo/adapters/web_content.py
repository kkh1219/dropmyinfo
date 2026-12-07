"""Local, bounded extraction of main content from an already validated public URL.

Structured Recipe fields are whitelisted; reviews are never flattened into them.
The returned snapshot is text-only HTML with no executable or remote resources.
"""
from html import escape
import json
import re
from bs4 import BeautifulSoup

EXTRACTOR_VERSION=2
NOISE=re.compile(r'(?:^|[\s_-])(?:comments?|commentlist|replies|reviews?|related(?:-posts)?|recommend(?:ed|ations?)?|advert(?:isement)?s?|ads|social|share|sharing|cookie(?:-banner)?)(?:$|[\s_-])',re.I)


def clean(value):
    if not isinstance(value,str):return ''
    return BeautifulSoup(value,'html.parser').get_text(' ',strip=True)


def values(value,depth=0):
    if depth>24:return []
    if isinstance(value,str):return [clean(value)] if value.strip() else []
    if isinstance(value,list):return [part for item in value for part in values(item,depth+1)]
    if isinstance(value,dict):
        children=value.get('itemListElement')
        if children is not None:return ([clean(value.get('name',''))] if value.get('name') else [])+values(children,depth+1)
        return values(value.get('text') or value.get('name') or value.get('value'),depth+1)
    return []


def recipe_nodes(value,depth=0):
    if depth>12:return
    if isinstance(value,list):
        for item in value:yield from recipe_nodes(item,depth+1)
    elif isinstance(value,dict):
        kinds=value.get('@type',[]);kinds=[kinds] if isinstance(kinds,str) else kinds
        if isinstance(kinds,list) and any(isinstance(k,str) and k.rsplit('/',1)[-1]=='Recipe' for k in kinds):yield value
        yield from recipe_nodes(value.get('@graph'),depth+1)


def extract_page(content,url,fallback_title,mime='text/html'):
    if mime.startswith('text/plain'):
        title=fallback_title;text=content.strip()[:250000];method='plain'
    else:
        soup=BeautifulSoup(content,'html.parser')
        title=soup.title.get_text(' ',strip=True) if soup.title else fallback_title
        recipe=None
        for script in soup.find_all('script',type='application/ld+json'):
            try:data=json.loads(script.string or script.get_text())
            except (ValueError,TypeError,RecursionError):continue
            for node in recipe_nodes(data):
                ingredients=values(node.get('recipeIngredient') or node.get('ingredients'))
                steps=values(node.get('recipeInstructions'))
                if ingredients and steps:
                    recipe=(node,ingredients,steps);break
            if recipe:break
        if recipe:
            node,ingredients,steps=recipe;title=clean(node.get('name')) or title
            sections=[title,clean(node.get('description'))]
            for key,label in [('recipeYield','분량'),('prepTime','준비 시간'),('cookTime','조리 시간'),('totalTime','전체 시간')]:
                if text_values:=values(node.get(key)):sections.append(label+': '+' · '.join(text_values))
            sections+=['재료\n'+'\n'.join(ingredients),'조리 순서\n'+'\n'.join(f'{i}. {step}' for i,step in enumerate(steps,1))]
            text='\n\n'.join(s for s in sections if s)[:250000];method='recipe'
        else:
            for tag in list(soup.find_all(['script','style','nav','footer','noscript','iframe','form','aside','button','input','dialog','svg'])):tag.decompose()
            for tag in list(soup.find_all(True)):
                if tag.name is None or tag.attrs is None:continue
                marker=' '.join([str(tag.get('id','')),*tag.get('class',[])])
                if tag.has_attr('hidden') or tag.get('aria-hidden')=='true' or tag.get('role') in {'navigation','complementary','banner'} or NOISE.search(marker):tag.decompose()
            body=soup.select_one('[itemprop="articleBody"],.entry-content,.post-content,.article-body,.article-content') or soup.find('article') or soup.find('main') or soup.find(attrs={'role':'main'}) or soup.body or soup
            # Block boundaries remain source paragraph boundaries in the reader.
            text=body.get_text('\n',strip=True)[:250000];method='article'
    snapshot=('<article><pre>'+escape(text)+'</pre></article>').encode('utf-8')
    return {'title':title,'text':text,'url':url,'snapshot':snapshot,'extractor_version':EXTRACTOR_VERSION,'extraction_method':method}
