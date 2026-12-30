"""Informational reports never become authority for a trading action."""
import sys
from pathlib import Path
from unittest.mock import Mock
import pytest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app

@pytest.fixture
def engine(tmp_path):
    e = app.Engine(tmp_path)
    yield e
    e.research.close()
    e.store.db.close()

def test_manual_rejects_even_a_mislabeled_briefing_rating(engine):
    engine.research.get = Mock(return_value={'source':'briefing','status':'complete','rating':'Buy'})
    engine.build = Mock(side_effect=AssertionError('Must not prepare an order'))
    with pytest.raises(app.Problem,match='每日资讯'):
        engine.preview({'research_id':'news','inst':'BTC-USDT','side':'buy','amount':'100'})
    engine.build.assert_not_called()

def test_auto_rejects_briefing_before_processing_rating(engine):
    engine.enabled = True
    engine.reconcile = Mock()
    engine.unsettled = Mock(return_value=False)
    engine.strategy = Mock(return_value={'kind':'tradingagents_original','active_job':'news'})
    engine.research.get = Mock(return_value={'source':'briefing','status':'complete','rating':'Buy'})
    engine.submit = Mock()
    with pytest.raises(app.Problem,match='每日资讯'):
        engine.auto_tick()
    engine.submit.assert_not_called()

def test_daily_generation_does_not_interrupt_enabled_auto(engine):
    engine.enabled = True
    engine.research.start_briefing = Mock()
    with pytest.raises(app.Problem,match='自动交易运行中'):
        engine.daily_briefing({'topics':['BTC-USD']})
    assert engine.enabled
    engine.research.start_briefing.assert_not_called()

def test_active_briefing_prevents_auto_activation(engine):
    engine.connected = True
    engine.research.recent_briefings = Mock(return_value=[{'status':'running'}])
    with pytest.raises(app.Problem,match='每日资讯仍在生成'):
        engine.auto_review()
    with pytest.raises(app.Problem,match='每日资讯仍在生成'):
        engine.toggle_auto({'enabled':True,'confirmation':'ENABLE_AUTO','environment':engine.environment})
    assert not engine.enabled
