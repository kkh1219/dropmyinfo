import pytest
from dropmyinfo.domain.rules import AppError, check_version, validate_capture, classify_topics, ai_permission, safe_title, rrf


@pytest.mark.parametrize('actual,expected', [(1,0),(5,4),(2,3)])
def test_conflict_never_silently_overwrites(actual, expected):
    with pytest.raises(AppError, match='VERSION_CONFLICT'):
        check_version(actual, expected)


def test_equal_version_can_be_saved():
    check_version(4,4)


@pytest.mark.parametrize('value', ['', '  ', '\n\t'])
def test_blank_capture_is_rejected(value):
    with pytest.raises(AppError): validate_capture('text', value)


@pytest.mark.parametrize('value', ['javascript:alert(1)', 'file:///etc/passwd', 'https://user:secret@example.org', 'http://'])
def test_unsafe_link_is_rejected(value):
    with pytest.raises(AppError): validate_capture('url', value)


def test_text_limit_is_explicit_not_silent_truncation():
    with pytest.raises(AppError): validate_capture('text', 'x'*250001)


@pytest.mark.parametrize('state,allowed', [('UNVERIFIED',False),('COST_POLICY_UNVERIFIED',False),('VERIFIED_PLAN_ONLY',True)])
def test_cost_policy_fails_closed(state, allowed):
    assert ai_permission(True, True, state) == allowed


def test_external_policy_wins_over_connection():
    assert not ai_permission(False, True, 'VERIFIED_PLAN_ONLY')


def test_no_auth_is_not_plan_access():
    assert not ai_permission(True, False, 'VERIFIED_PLAN_ONLY')


def test_user_supplied_title_is_display_only():
    assert '/' not in safe_title('../../회의/메모.txt')


def test_local_classification_is_labelled_and_multitopic():
    assert {'회사','브랜딩'} <= set(classify_topics('회사 신제품 브랜드 캠페인 제안서'))


def test_unclassified_is_not_forced_into_a_fake_topic():
    assert classify_topics('qwerty 9831') == []


def test_rank_fusion_is_document_deduplicated():
    result=rrf([['a','b','a'],['b','c']])
    assert result[0]=='b' and len(result)==3
