"""Versioned local inference preferences. Billing permission is a separate gate."""
from dropmyinfo.domain.rules import AppError

KEY = 'ai-options:v1'
DEFAULTS = {'schema_version': 2, 'version': 1, 'reasoning_effort': 'low', 'max_output_tokens': 2048, 'daily_request_limit': None, 'fallback_policy': 'disabled'}


def validate_values(value):
    if not isinstance(value.get('reasoning_effort'), str) or value['reasoning_effort'] not in {'low', 'medium', 'high'}:
        raise AppError('INVALID_AI_OPTIONS', '추론 강도는 Low, Medium, High 중에서 선택하세요.', 422)
    if type(value.get('max_output_tokens')) is not int or value['max_output_tokens'] not in {2048, 4096, 8192}:
        raise AppError('INVALID_AI_OPTIONS', '생성 토큰 상한은 2048, 4096, 8192 중에서 선택하세요.', 422)
    if 'daily_request_limit' not in value or value.get('daily_request_limit') is not None and (type(value.get('daily_request_limit')) is not int or not 1 <= value['daily_request_limit'] <= 50):
        raise AppError('INVALID_AI_OPTIONS', '하루 요청 제한은 해제하거나 1~50회로 설정하세요.', 422)
    if value.get('fallback_policy') != 'disabled':
        raise AppError('INVALID_AI_OPTIONS', '자동 모델 전환은 허용하지 않습니다.', 422)
    return value


def read_options(value):
    if value is None:
        return dict(DEFAULTS)
    if not isinstance(value, dict) or value.get('schema_version') not in {1,2} or type(value.get('version')) is not int or value['version'] < 1:
        raise AppError('AI_OPTIONS_VERSION', 'AI 설정 버전을 확인할 수 없습니다. 요청을 보내지 않았습니다.', 409)
    return validate_values({**value, 'schema_version': 2})


def patch_options(current, body):
    if not isinstance(body, dict) or set(body) - {'expected_version', 'reasoning_effort', 'max_output_tokens', 'daily_request_limit'}:
        raise AppError('INVALID_AI_OPTIONS', '허용되지 않은 AI 설정 항목입니다.', 422)
    if type(body.get('expected_version')) is not int or body['expected_version'] != current['version']:
        raise AppError('VERSION_CONFLICT', '다른 기기에서 AI 설정이 바뀌었습니다. 새로 확인하세요.', 409)
    changes = {k: v for k, v in body.items() if k != 'expected_version'}
    return validate_values({**current, **changes, 'version': current['version'] + 1})
