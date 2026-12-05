from pathlib import Path
import pytest
from dropmyinfo.adapters.embedding import LocalEmbedding

@pytest.mark.model
def test_pinned_offline_model_understands_korean_related_phrases():
    model=LocalEmbedding(Path('.runtime/models/e5'))
    if not model.ready:pytest.skip('Run scripts/download_model.py first')
    query=model.encode(['고객이 직접 참여한 브랜드 홍보 사례'],query=True)[0]
    docs=model.encode(['팝업 스토어에서 방문객이 신제품을 체험하고 후기를 공유하는 캠페인','수학 수업의 미분과 적분 공식 정리'])
    scores=[sum(a*b for a,b in zip(query,d)) for d in docs]
    assert len(query)==384 and scores[0]>scores[1]+.05
