"""Chat boundary, cancellation and public-stage SSE transport; no paid model calls."""
import io
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock
import pytest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from chat_bridge import validate_chat, stream_chat


def payload():
    return dict(prompt='支撑位失效了吗？',symbol='BTC-USDT',market='crypto',timeframe='4h',
                chart=dict(symbol='BTC-USDT',period='4H',indicators=[],drawings=[]),
                history=[{'role':'user','content':'之前的支撑位在哪？'}])


def test_validation():
    d=payload();d['secret']='never_forward';d['chart']['secret']='never_forward'
    assert 'secret' not in str(validate_chat(d))
    for change in [dict(prompt=''),dict(timeframe='1m'),dict(history=[{'role':'system','content':'x'}]),
                   dict(chart={'symbol':'NVDA','period':'4H'}),dict(history=[{'role':'user','content':'x'}]*9)]:
        with pytest.raises(ValueError):validate_chat({**payload(),**change})
    d=payload();d['chart']['quote']={'price':float('nan')}
    with pytest.raises(ValueError):validate_chat(d)


def handler(output=None):
    return SimpleNamespace(wfile=output or io.BytesIO(),send_response=Mock(),send_header=Mock(),end_headers=Mock())


def engine(status='complete'):
    research=Mock()
    research.start_chat.return_value={'id':'chat-1'}
    research.get.return_value={'id':'chat-1','stage':'final_trade_decision','status':status,
                              'reports':{'market_report':'技术分析','final_trade_decision':'裁决'},'rating':'Hold','error':''}
    symbols=Mock();symbols.resolve.return_value={'symbol':'BTC-USDT','market':'crypto'}
    return SimpleNamespace(enabled=False,ai={'provider':'test'},region='global',data_sources={},symbols=symbols,research=research)


def test_sse_public_sections_and_done():
    h,e=handler(),engine();stream_chat(h,e,payload())
    blocks=h.wfile.getvalue().decode().strip().split('\n\n')
    events=[(b.split('\n')[0][7:],json.loads(b.split('\n')[1][6:])) for b in blocks]
    assert events[0][0]=='started' and events[-1][0]=='done'
    assert any(event=='delta' and data['text']=='技术分析' for event,data in events)
    assert e.research.start_chat.call_args.args[3]['period']=='4H'
    assert events[-1][1]['status']=='complete'
    e.research.cancel.assert_not_called()


def test_disconnect_cancels_worker():
    class Broken(io.BytesIO):
        def write(self,data):raise BrokenPipeError()
    e=engine('running');stream_chat(handler(Broken()),e,payload())
    e.research.cancel.assert_called_once_with('chat-1')


def test_no_model_does_not_start_task():
    from app import Problem
    e=engine();e.ai=None
    with pytest.raises(Problem):stream_chat(handler(),e,payload())
    e.research.start_chat.assert_not_called()


def test_chat_cannot_be_used_for_order_preview():
    from app import Engine, Problem
    e=object.__new__(Engine);e.research=Mock();e.research.get.return_value={'source':'chat'}
    with pytest.raises(Problem):e.preview({'research_id':'chat-1'})
