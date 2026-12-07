"""Owner-authorized, single synthetic inference after actual cost verification.

Run inside the API container. Never prints credentials or reads library content.
The negative gate uses an in-process read overlay, never changes saved policy.
"""
from datetime import timedelta
import json
import httpx

from dropmyinfo.bootstrap.api import create_app
from dropmyinfo.adapters.auth import utcnow
from dropmyinfo.domain.rules import AppError


def main():
    ai = create_app().state.container.ai
    before = ai.status()
    assert before['state'] == 'READY', 'Actual verified subscription is required'
    calls = []
    ai.http.event_hooks = {'response': [lambda r: calls.append({'path': r.request.url.path, 'status': r.status_code})]}
    result = {'synthetic_input_only': True, 'originals_or_notes_sent': False,
              'api_key_used': False, 'paid_fallback': False, 'model': before['model']}
    try:
        answer = ai.generate('근거만 사용해 개장 시각을 HH:MM 형식으로 답하고 [c1]을 붙이세요. 다른 내용은 추가하지 마세요.',
                             [{'id': 'c1', 'text': '검증용 도마뱀 도서관의 개장 시각은 09:30이다.'}],
                             '도마뱀 도서관의 개장 시각은?')
        result.update(real_inference_completed=True, synthetic_answer=answer,
                      expected_fact_and_citation='09:30' in answer and '[c1]' in answer)
    except (AppError, httpx.HTTPError) as error:
        result.update(real_inference_completed=False, error=getattr(error, 'code', type(error).__name__))
    result.update(events=calls, real_inference_requests=ai.request_count,
                  daily_usage_delta=ai.status()['daily_requests_used']-before['daily_requests_used'])
    # Prove the final gate with the real saved account, without mutating its vault.
    real_vault = ai.vault
    class ExpiringPolicy:
        expired = False
        def read(self, name, default=None):
            value = real_vault.read(name, default)
            if name == 'cost-policy' and self.expired:
                return {**value, 'verified_until': (utcnow()-timedelta(seconds=1)).isoformat()}
            return value
    overlay = ExpiringPolicy(); actual_token = ai.token
    def token_then_expire():
        token = actual_token(); overlay.expired = True; return token
    ai.vault = overlay; ai.token = token_then_expire
    count = ai.request_count; network_count = len(calls)
    try:
        ai.generate('', [], 'This negative check must never reach inference')
        result['expired_after_token_blocked'] = False
    except AppError as error:
        result['expired_after_token_blocked'] = error.code == 'COST_POLICY_UNVERIFIED'
    finally:
        ai.vault = real_vault
    result['negative_check_inference_requests'] = ai.request_count-count
    result['negative_check_network_requests'] = len(calls)-network_count
    result['saved_cost_policy_unchanged'] = ai.status()['cost_verified_until'] == before['cost_verified_until']
    print(json.dumps(result, ensure_ascii=False))
    assert result.get('real_inference_completed') and result.get('expected_fact_and_citation')
    assert result['real_inference_requests'] == 1 and result['daily_usage_delta'] == 1
    assert result['expired_after_token_blocked'] and result['negative_check_inference_requests'] == 0
    assert result['negative_check_network_requests'] == 0 and result['saved_cost_policy_unchanged']


if __name__ == '__main__': main()
