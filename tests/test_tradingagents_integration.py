"""Offline integration: real upstream graph, scripted model and exchange data."""
import importlib.util
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / 'vendor/TradingAgents'))
import ta_worker

spec = importlib.util.spec_from_file_location('upstream_graph_test', ROOT / 'vendor/TradingAgents/tests/test_graph_end_to_end.py')
upstream = importlib.util.module_from_spec(spec)
spec.loader.exec_module(upstream)


import pytest

@pytest.mark.parametrize("specialist", [False, True, "chat"])
def test_shell_runs_original_graph_and_okx_tools(monkeypatch, tmp_path, specialist):
    import app
    import ta_okx_data
    from tradingagents.graph import trading_graph
    from tradingagents.dataflows import router
    today = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    upstream.offline.__wrapped__(monkeypatch, tmp_path)
    monkeypatch.setattr(upstream, 'ARGS', dict(upstream.ARGS, symbol='BTC-USDT', ticker='BTC-USDT',
                                            curr_date=today, end_date=today, start_date=today))
    class PublicOKX:
        def __init__(self, *args): pass
        def ticker(self, inst): return {'last':'100','ts':'1780000000000'}
        def call(self, path, params):
            if path.endswith('instruments'): return [{'state':'live','instId':'BTC-USDT'}]
            assert path.endswith('history-candles') or path.endswith('/candles')
            end = datetime.now(timezone.utc).replace(hour=0,minute=0,second=0,microsecond=0)
            return [[str(int((end-timedelta(days=i+1)).timestamp()*1000)), '100','110','90','101','1000','0','0','1'] for i in range(300)]
    monkeypatch.setattr(app, 'OKX', PublicOKX)
    monkeypatch.setattr(ta_okx_data.OKXData, 'news', lambda *a: 'Offline underlying news')
    model = upstream.ScriptedModel(structured=True)
    monkeypatch.setattr(trading_graph, 'create_tier_client', lambda *a, **k: upstream._Client(model))
    contexts=[]
    original_stream=trading_graph.TradingAgentsGraph.stream_run
    def stream(self,initial,**kwargs):
        contexts.append(initial['instrument_context'])
        yield from original_stream(self,initial,**kwargs)
    monkeypatch.setattr(trading_graph.TradingAgentsGraph,'stream_run',stream)
    seen = []
    real_stock, real_indicators = ta_okx_data.OKXData.stock, ta_okx_data.OKXData.indicators
    def stock(self, *a, **kw): seen.append('stock'); return real_stock(self, *a, **kw)
    def indicators(self, *a, **kw): seen.append('indicators'); return real_indicators(self, *a, **kw)
    monkeypatch.setattr(ta_okx_data.OKXData, 'stock', stock)
    monkeypatch.setattr(ta_okx_data.OKXData, 'indicators', indicators)
    events = []
    result = ta_worker.run({'inst':'BTC-USDT','region':'global','environment':'demo','data_dir':str(tmp_path),
        **({'source':'chat' if specialist=='chat' else 'symbol','market':'crypto','descriptor':{'id':'crypto:BTC-USDT','symbol':'BTC-USDT','market':'crypto','kind':'SPOT','name':'Bitcoin','exchange':'OKX','currency':'USDT','source':'OKX'},'timeframe':'4h' if specialist=='chat' else '1h','period':'4H' if specialist=='chat' else '1H', 'prompt':'QUESTION_MARKER 支撑位失效了吗？','history':[{'role':'user','content':'HISTORY_MARKER'}],'chart':{'symbol':'BTC-USDT','period':'4H','drawings':[{'type':'horizontal','points':[{'t':1,'p':95}]}]}} if specialist else {}),
        'model':{'provider':'ollama','key':'','quick_model':'scripted','deep_model':'scripted',
                 'debate_rounds':1,'analysts':['market','news','social']}}, events.append)
    assert result['rating'] == 'Overweight'
    assert result['engine']['entry'] == 'TradingAgentsGraph.stream_run'
    assert '/vendor/TradingAgents/tradingagents/' in result['engine']['source']
    assert result['evidence']['rows'] == 300
    for key in ('market_report','news_report','sentiment_report','research_bull_history','research_bear_history',
                'investment_plan','trader_investment_plan','risk_aggressive_history','risk_conservative_history',
                'risk_neutral_history','final_trade_decision'):
        assert result['reports'][key], key
    if not specialist: assert {'stock','indicators'} <= set(seen)
    else: assert result['evidence']['bar']==('4H' if specialist=='chat' else '1H')
    assert list((tmp_path / 'original-report').rglob('*.md'))
    assert len(model.calls) > 5
    if specialist=='chat':
        assert 'QUESTION_MARKER' in contexts[0] and 'HISTORY_MARKER' in contexts[0]
        assert 'horizontal' in contexts[0] and '4H' in contexts[0]
    assert any(e['type']=='progress' and e.get('reports') for e in events)
    # Adapter mappings are process-local in production; restore test process.
    for method in ('get_stock_data','get_indicators','get_news'):
        router.VENDOR_METHODS[method].pop('harbor_okx', None)


def test_indicator_output_uses_okx_daily_prices():
    import pandas as pd
    from ta_okx_data import OKXData
    data = object.__new__(OKXData)
    data.inst = 'BTC-USDT'
    data.frame = pd.DataFrame({'Date':pd.date_range('2026-01-01',periods=220),
                              'Open':100.,'High':110.,'Low':90.,'Close':101.,'Volume':1000.})
    output = data.indicators('BTC-USDT','close_200_sma','2026-09-01',5)
    assert '101.0' in output
    import pytest
    with pytest.raises(ValueError): data.stock('NVDA','2026-01-01','2026-09-01')
