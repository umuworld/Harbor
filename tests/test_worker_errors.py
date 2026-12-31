import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ta_worker import effective_max_tokens, install_opencode_headers, is_opencode_endpoint, normalize_model_id, worker_error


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


def test_deepseek_model_normalization_and_max_tokens_suppression():
    assert normalize_model_id('deepseek', ' Deepseek-flash ') == 'deepseek-flash'
    assert normalize_model_id('openai', 'GPT-5.6-Luna') == 'gpt-5.6-luna'
    assert normalize_model_id('openai_compatible', 'MiniMax-M2.7') == 'MiniMax-M2.7'
    assert effective_max_tokens('deepseek', 4096) is None
    assert effective_max_tokens('qwen-cn', 4096) is None
    assert effective_max_tokens('openai_compatible', 4096) is None
    assert effective_max_tokens('openai', 4096) == 4096
    assert effective_max_tokens('anthropic', 4096) == 4096
    assert effective_max_tokens('google', 4096) == 4096


def test_invalid_request_error_classifies_safe_hints_without_leaking_secrets():
    BadReq = type('OpenAIInvalidRequestError', (Exception,), {})

    e_model = BadReq('Model Not Exist; Bearer sk-secret-123')
    msg_model = worker_error(e_model)
    assert '模型名称不存在' in msg_model and 'sk-secret-123' not in msg_model
    assert 'OpenAIInvalidRequestError' not in msg_model

    e_param = BadReq('Unknown field max_completion_tokens; Authorization: sk-secret-456')
    msg_param = worker_error(e_param)
    assert '请求参数' in msg_param and 'sk-secret-456' not in msg_param
    assert 'OpenAIInvalidRequestError' not in msg_param

    e_bal = BadReq('Insufficient Balance; token=sk-secret-789')
    msg_bal = worker_error(e_bal)
    assert '余额不足' in msg_bal and 'sk-secret-789' not in msg_bal

    e_reason = BadReq('Missing reasoning_content field in assistant message')
    assert '思考上下文' in worker_error(e_reason)

    e_tool = BadReq('does not support tools for this model')
    assert '工具调用' in worker_error(e_tool)

    e_code = BadReq('raw secret body sk-never-leak')
    e_code.body = {'error': {'code': 'invalid_request_error', 'message': 'sk-never-leak'}}
    msg_code = worker_error(e_code)
    assert '拒绝了本次请求' in msg_code and 'sk-never-leak' not in msg_code and 'OpenAIInvalidRequestError' not in msg_code

    e_sess = BadReq('Request is missing x-opencode-session')
    e_sess.body = {'type': 'error', 'error': {'type': 'MissingSessionID', 'message': 'missing x-opencode-session'}}
    assert '会话标识' in worker_error(e_sess)


def test_verified_snapshot_includes_same_day_intraday_bars():
    import pandas as pd
    from ta_symbol_data import SymbolData

    sd = object.__new__(SymbolData)
    sd.inst = '002124.SZ'
    sd.period = '1H'
    sd.asof = '2026-12-31'
    sd.descriptor = {'symbol': '002124.SZ', 'name': '天邦食品', 'market': 'cn', 'source': '新浪财经'}
    sd.price_source = '新浪财经 · 深市主板'
    rows = []
    # 35 bars spanning 12-20 .. 12-31 07:00 UTC (15:00 Beijing time)
    base = pd.Timestamp('2026-12-20 02:30:00')
    for i in range(34):
        ts = base + pd.Timedelta(hours=i * 6)
        rows.append(dict(Date=ts, Open=1.70, High=1.72, Low=1.69, Close=1.71, Volume=100000))
    rows.append(dict(Date=pd.Timestamp('2026-12-31 07:00:00'), Open=1.75, High=1.77, Low=1.74, Close=1.76, Volume=250000))
    sd.frame = pd.DataFrame(rows)

    snap = sd.verified_snapshot('002124.SZ', '2026-12-31')
    assert '2026-12-31 15:00（北京时间）' in snap
    assert '| 收盘 | 1.76 |' in snap
    assert 'Latest trading row used' not in snap


def test_opencode_go_session_header_injection_is_host_scoped():
    import httpx2

    assert is_opencode_endpoint('https://opencode.ai/zen/go/v1')
    assert is_opencode_endpoint('https://opencode.ai/inference/go/openai/v1')
    assert not is_opencode_endpoint('https://api.deepseek.com')
    assert not is_opencode_endpoint('https://evil-opencode.ai/v1')

    sid = install_opencode_headers('https://opencode.ai/zen/go/v1', 'job123456')
    assert sid == 'ses_job123456'
    client = httpx2.Client()
    try:
        req_oc = client.build_request('POST', 'https://opencode.ai/zen/go/v1/chat/completions', json={'model': 'deepseek-v4.1-flash'})
        assert req_oc.headers.get('x-opencode-session') == 'ses_job123456'
        assert req_oc.headers.get('user-agent') == 'HarborTrader/0.7.0'

        req_other = client.build_request('POST', 'https://api.deepseek.com/chat/completions', json={'model': 'deepseek-flash'})
        assert req_other.headers.get('x-opencode-session') is None
    finally:
        client.close()


def test_concurrent_symbol_reports_up_to_limit_with_isolation(monkeypatch, tmp_path):
    import pytest
    import ta_bridge

    class DeferredThread:
        def __init__(self, target, args, daemon=True):
            self.target, self.args = target, args
        def start(self):
            pass

    monkeypatch.setattr(ta_bridge.threading, 'Thread', DeferredThread)
    research = ta_bridge.Research(tmp_path)
    monkeypatch.setattr(research, 'health', lambda: {'installed': True})
    model = {'provider': 'deepseek', 'quick_model': 'deepseek-flash', 'deep_model': 'deepseek-flash', 'key': 'sk-test', 'debate_rounds': 1}

    j1 = research.start_symbol({'symbol': '002124.SZ', 'market': 'cn', 'name': '天邦食品'}, model)
    j2 = research.start_symbol({'symbol': '600519.SS', 'market': 'cn', 'name': '贵州茅台'}, model)
    j3 = research.start_symbol({'symbol': 'NVDA', 'market': 'us', 'name': 'NVIDIA'}, model)
    assert len({j1['id'], j2['id'], j3['id']}) == 3

    # Duplicate same-symbol rejected
    with pytest.raises(ValueError, match='正在生成专项研报'):
        research.start_symbol({'symbol': '002124.SZ', 'market': 'cn', 'name': '天邦食品'}, model)

    # 4th concurrent symbol rejected
    with pytest.raises(ValueError, match='最多同时生成'):
        research.start_symbol({'symbol': 'AAPL', 'market': 'us', 'name': 'Apple'}, model)

    # Non-symbol briefing/trade analysis stays mutually exclusive
    with pytest.raises(ValueError, match='已有 TradingAgents 分析'):
        research.start_briefing(model, topics=['SPY'])

    # Canceling one symbol frees a slot while keeping the other two active
    research.cancel(j1['id'])
    assert research.get(j1['id'])['status'] == 'canceled'
    assert research.get(j2['id'])['status'] == 'queued'
    assert research.get(j3['id'])['status'] == 'queued'
    j4 = research.start_symbol({'symbol': 'AAPL', 'market': 'us', 'name': 'Apple'}, model)
    assert j4['inst'] == 'AAPL'
