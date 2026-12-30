import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ta_worker import worker_error


def test_missing_component_names_dependency_without_exposing_exception_text():
    error = ModuleNotFoundError('secret request headers', name='langchain_openai.data')
    message = worker_error(error)
    assert 'langchain_openai.data' in message
    assert '运行组件缺失' in message
    assert 'secret' not in message


def test_untrusted_module_names_and_provider_errors_are_not_exposed():
    for name in ('sk-private-key', 'langchain_openai.secret\nAuthorization: private', None):
        message = worker_error(ModuleNotFoundError('private', name=name))
        assert 'private' not in message
    assert 'private' not in worker_error(RuntimeError('Authorization: private'))


def test_connection_error_has_actionable_hint_without_raw_credentials():
    error_type = type('OpenAIConnectionError', (Exception,), {})
    message = worker_error(error_type('Authorization: private'))
    assert '连接中断' in message and '已完成' in message
    assert 'private' not in message
