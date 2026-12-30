"""Daily briefing: native news-only graph and isolated persisted jobs, all offline."""
import io
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "vendor/TradingAgents"))
os.environ["PYTHON_DOTENV_DISABLED"] = "1"

import ta_bridge
import ta_worker
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from pydantic import Field


MODEL = {"provider": "ollama", "key": "", "quick_model": "offline-test", "deep_model": "unused",
         "debate_rounds": 1, "analysts": ["market"], "revision": "test-config"}


class NewsModel(BaseChatModel):
    tools: tuple = ()
    prompts: list = Field(default_factory=list)
    skip_tools: bool = False

    @property
    def _llm_type(self):
        return "offline-news-test"

    def bind_tools(self, tools, **kwargs):
        return self.model_copy(update={"tools": tuple(tools)})

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
        self.prompts.append(messages)
        if self.tools and not self.skip_tools and not isinstance(messages[-1], ToolMessage):
            calls = [
                {"name": "get_news", "id": "news-1", "args": {"start_date": "2026-10-08", "end_date": "2099-01-01"}},
                {"name": "get_global_news", "id": "news-2", "args": {"curr_date": "2099-01-01", "look_back_days": 7, "limit": 4}},
            ]
            answer = AIMessage(content="", tool_calls=calls)
        else:
            # Deliberately includes BUY prose: informational jobs must never parse it.
            answer = AIMessage(content="离线测试资讯。来源 https://example.com/source\n\n**Rating**: Buy\n\n|消息|影响|\n|测试|待观察|")
        return ChatResult(generations=[ChatGeneration(message=answer)])


def configure_news_test(monkeypatch):
    from tradingagents import llm_clients
    from tradingagents.dataflows import router
    from tradingagents.graph import trading_graph
    model = NewsModel()
    clients, calls = [], []

    def client(config, tier, **kwargs):
        clients.append((config, tier))
        return type("Client", (), {"get_llm": lambda self: model})()

    def forbid(*args, **kwargs):
        raise AssertionError("A news briefing must never create a trading/manager graph or price tool")

    monkeypatch.setattr(llm_clients, "create_tier_client", client)
    monkeypatch.setattr(trading_graph.TradingAgentsGraph, "__init__", forbid)
    for name, vendors in router.VENDOR_METHODS.items():
        for vendor in vendors:
            monkeypatch.setitem(vendors, vendor, forbid)

    def news(ticker, start_date, end_date):
        calls.append(("news", ticker, start_date, end_date))
        return "Retrieved offline news. Source: https://example.com/source"

    def global_news(date, look_back, limit):
        calls.append(("global", date, look_back, limit))
        return "Retrieved offline macro news. Source: https://example.com/macro"

    import briefing_data
    monkeypatch.setattr(briefing_data.BriefingData, "news", lambda self, *a, **kw: news(*a, **kw))
    monkeypatch.setattr(briefing_data.BriefingData, "global_news", lambda self, *a, **kw: global_news(*a, **kw))
    return model, clients, calls


def test_native_news_only_graph_streams_three_topics_without_trade_rating(monkeypatch, tmp_path):
    model, clients, calls = configure_news_test(monkeypatch)
    events = []
    result = ta_worker.run({"source": "briefing", "inst": "DAILY-BRIEFING", "model": MODEL,
                           "data_dir": str(tmp_path), "date": "2026-10-15",
                           "topics": ["BTC-USD", "XAUT-USD", "SPY"]}, events.append)
    assert result["rating"] is None
    assert set(result["reports"]) == {"daily_crypto", "daily_gold", "daily_stocks"}
    assert result["evidence"]["informational_only"] is True
    assert result["evidence"]["timezone"] == "Asia/Shanghai"
    assert result["engine"]["entry"] == "create_news_analyst / _analyst_graph (news only)"
    assert "/vendor/TradingAgents/tradingagents/" in result["engine"]["source"]
    assert [c[1] for c in calls if c[0] == "news"] == ["BTC-USD", "GC=F", "SPY"]
    assert all(c[3] == "2026-10-15" for c in calls if c[0] == "news")
    assert all(c[1] == "2026-10-15" for c in calls if c[0] == "global")
    assert len(clients) == 1 and clients[0][1] == "quick"
    assert clients[0][0]["quick_think_llm"] == "offline-test"
    assert len(model.prompts) == 6  # one tool round + one report for each native news analyst
    assert "You are a news researcher" in model.prompts[0][0].content
    assert "报告排版约束" in model.prompts[0][0].content
    assert "单元格内禁止换行" in model.prompts[0][0].content
    assert "Today's date is 2026-10-15" in model.prompts[0][0].content
    assert "gold futures news is background" in model.prompts[2][0].content.lower()
    assert len([e for e in events if e.get("reports") and e["type"] == "progress"]) == 3
    assert len(list((tmp_path / "original-briefing").glob("*.md"))) == 3
    gold = result["evidence"]["topics"]["daily_gold"]
    assert gold["news_symbol"] == "GC=F"
    assert set(gold["source_urls"]) == {"https://example.com/source", "https://example.com/macro"}


def test_selected_topic_does_not_run_other_sections(monkeypatch, tmp_path):
    _, _, calls = configure_news_test(monkeypatch)
    result = ta_worker.run_briefing({"model": MODEL, "data_dir": str(tmp_path),
                                   "date": "2026-10-15", "topics": ["SPY"]}, lambda e: None)
    assert set(result["reports"]) == {"daily_stocks"}
    assert len(calls) == 2


def test_default_briefing_covers_six_topics_with_distinct_asian_market_proxies(monkeypatch, tmp_path):
    model, _, calls = configure_news_test(monkeypatch)
    result = ta_worker.run_briefing({"model": MODEL, "data_dir": str(tmp_path),
                                   "date": "2026-10-16"}, lambda e: None)
    assert set(result["reports"]) == {"daily_crypto", "daily_gold", "daily_stocks",
                                      "daily_korea", "daily_japan", "daily_china"}
    assert [c[1] for c in calls if c[0] == "news"] == ["BTC-USD", "GC=F", "SPY", "^KS11", "^N225", "000001.SS"]
    assert len(model.prompts) == 12
    evidence = result["evidence"]["topics"]
    assert evidence["daily_korea"]["news_symbol"] == "^KS11"
    assert evidence["daily_japan"]["news_symbol"] == "^N225"
    assert evidence["daily_china"]["news_symbol"] == "000001.SS"
    assert "only as a Shanghai A-share" in evidence["daily_china"]["scope"]
    assert "does not represent the entire Shanghai/Shenzhen" in model.prompts[10][0].content
    assert "Hong Kong stocks" in model.prompts[10][0].content
    assert result["rating"] is None
    assert len(list((tmp_path / "original-briefing").glob("*.md"))) == 6


def test_model_without_news_retrieval_does_not_publish_fiction(monkeypatch, tmp_path):
    model, _, _ = configure_news_test(monkeypatch)
    model.skip_tools = True
    events = []
    with pytest.raises(ValueError, match="没有查询新闻数据"):
        ta_worker.run_briefing({"model": MODEL, "data_dir": str(tmp_path),
                               "date": "2026-10-15", "topics": ["BTC-USD"]}, events.append)
    assert not any(e["type"] == "result" for e in events)
    assert not list((tmp_path / "original-briefing").glob("*.md"))


class DeferredThread:
    pending = []

    def __init__(self, target, args, daemon):
        self.target, self.args = target, args

    def start(self):
        self.pending.append((self.target, self.args))


def test_briefing_job_is_persisted_with_null_rating_and_no_credentials(monkeypatch, tmp_path):
    monkeypatch.setattr(ta_bridge.threading, "Thread", DeferredThread)
    monkeypatch.setattr(ta_bridge, "china_date", lambda: "2026-10-15")
    research = ta_bridge.Research(tmp_path)
    monkeypatch.setattr(research, "health", lambda: {"installed": True})
    model = dict(MODEL, provider="openai", key="private-model-key", endpoint="https://private.example/v1")
    job = research.start_briefing(model, topics=["SPY"], account="local-account", environment="demo")
    assert job["source"] == "briefing" and job["inst"] == "DAILY-BRIEFING"
    assert job["date"] == "2026-10-15" and job["topics"] == ["SPY"]
    assert job["rating"] is None and "key" not in job["settings"] and "endpoint" not in job["settings"]
    _, (jid, packet) = DeferredThread.pending[-1]
    assert packet["date"] == "2026-10-15" and packet["model"]["key"] == "private-model-key"
    with pytest.raises(ValueError, match="已有 TradingAgents 分析"):
        research.start_briefing(model)

    class Process:
        stdin = io.StringIO()
        stdout = io.StringIO("HARBOR_EVENT " + json.dumps({"type": "result", "rating": "Buy", "reports": {"daily_stocks": "news"}}) + "\n")
        def poll(self): return 0
        def wait(self, timeout=None): return 0

    # Do not use a real subprocess or access a provider.
    class Timer:
        def __init__(self, *args): pass
        def start(self): pass
        def cancel(self): pass
    monkeypatch.setattr(ta_bridge.threading, "Timer", Timer)
    monkeypatch.setattr(ta_bridge.subprocess, "Popen", lambda *a, **kw: Process())
    research._run(jid, packet)
    saved = research.get(jid)
    assert saved["status"] == "complete" and saved["stage"] == "每日资讯已生成"
    assert saved["rating"] is None  # even a malformed worker cannot attach an executable rating
    disk = (tmp_path / "research" / jid / "shell-result.json").read_text()
    assert "private-model-key" not in disk and "private.example" not in disk
    restored = ta_bridge.Research(tmp_path)
    assert restored.recent_briefings()[0]["reports"] == {"daily_stocks": "news"}
    assert restored.recent("local-account") == []


def test_cancel_before_process_start_is_persisted_and_restored(monkeypatch, tmp_path):
    monkeypatch.setattr(ta_bridge.threading, "Thread", DeferredThread)
    research = ta_bridge.Research(tmp_path)
    monkeypatch.setattr(research, "health", lambda: {"installed": True})
    job = research.start_briefing(MODEL, topics=["BTC-USD"])
    target, args = DeferredThread.pending[-1]
    research.cancel(job["id"])
    monkeypatch.setattr(ta_bridge.subprocess, "Popen", lambda *a, **kw: pytest.fail("Canceled job started a process"))
    target(*args)
    restored = ta_bridge.Research(tmp_path).recent_briefings()
    assert restored[0]["status"] == "canceled" and restored[0]["rating"] is None


def test_failed_and_canceled_briefings_survive_many_new_trading_reports(tmp_path):
    root = tmp_path / "research"
    for i in range(45):
        jid = str(i)
        folder = root / jid
        folder.mkdir(parents=True)
        job = {"id": jid, "source": "briefing" if i < 22 else "manual", "account": "account-" + str(i),
               "status": "failed" if i % 2 else "canceled", "created": i, "reports": {}, "rating": None}
        path = folder / "shell-result.json"
        path.write_text(json.dumps(job))
        os.utime(path, (i + 1, i + 1))
    restored = ta_bridge.Research(tmp_path)
    assert len(restored.recent_briefings()) == 20
    assert [j["id"] for j in restored.recent_briefings()] == [str(i) for i in range(21, 1, -1)]
    assert {j["status"] for j in restored.recent_briefings()} == {"failed", "canceled"}


@pytest.mark.parametrize("model", [None, {}, {"provider": "openai", "quick_model": "model"}])
def test_missing_model_is_a_chinese_configuration_error(tmp_path, model):
    with pytest.raises(ValueError, match="配置 TradingAgents 模型与密钥"):
        ta_bridge.Research(tmp_path).start_briefing(model)


def test_uninstalled_runtime_is_blocked(monkeypatch, tmp_path):
    research = ta_bridge.Research(tmp_path)
    monkeypatch.setattr(research, "health", lambda: {"installed": False})
    with pytest.raises(ValueError, match="运行环境未安装"):
        research.start_briefing(MODEL)


@pytest.mark.parametrize("topics", [[], "SPY", ["NVDA"], ["SPY", "NVDA"], [None], ["SPY"] * 7])
def test_unknown_topics_are_rejected(topics):
    with pytest.raises(ValueError, match="至少一个资讯主题"):
        ta_bridge.briefing_topics(topics)


def test_china_date_uses_china_midnight_not_host_timezone(monkeypatch):
    class FrozenDateTime:
        @staticmethod
        def now(tz):
            return datetime(2026, 10, 14, 17, 0, tzinfo=timezone.utc).astimezone(tz)
    monkeypatch.setattr(ta_bridge, "datetime", FrozenDateTime)
    assert ta_bridge.china_date() == "2026-10-15"


def test_history_orders_by_creation_not_file_write_order(tmp_path):
    from ta_bridge import Research
    research = Research(tmp_path)
    research.jobs = {'newer': {'id':'newer','source':'briefing','created':20},
                     'older': {'id':'older','source':'briefing','created':10}}
    assert [j['id'] for j in research.recent_briefings()] == ['newer','older']


def test_native_graph_uses_multisource_adapter_and_reports_missing_macro(monkeypatch,tmp_path):
    import briefing_data
    news, global_news = briefing_data.BriefingData.news, briefing_data.BriefingData.global_news
    configure_news_test(monkeypatch)
    monkeypatch.setattr(briefing_data.BriefingData,'news',news)
    monkeypatch.setattr(briefing_data.BriefingData,'global_news',global_news)
    def fetch(self,source):
        channel,_=source
        return ([{'title':'Bitcoin inflation '+channel,'url':'https://example.com/'+channel.replace(' ','-'),
                  'publisher':channel,'channel':channel,'published_at':'2026-10-14T12:00:00+00:00',
                  'summary':'Test excerpt','content_level':'feed_excerpt'}],{'channel':channel,'status':'ok','received':1})
    monkeypatch.setattr(briefing_data.BriefingData,'_fetch',fetch)
    result=ta_worker.run_briefing({'model':MODEL,'data_dir':str(tmp_path),'date':'2026-10-15','topics':['BTC-USD']},lambda e:None)
    q=result['evidence']['topics']['daily_crypto']['data_quality']
    assert q['publisher_count']==3
    assert q['macro']=='missing_key'
    assert ta_bridge.briefing_quality(result['evidence'])=='limited'
    assert result['rating'] is None
