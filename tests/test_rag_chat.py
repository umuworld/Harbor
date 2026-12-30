"""In-process tests for fast RAG SSE chat and RAG injection into upstream TradingAgentsGraph."""
import importlib.util
import io
import json
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "vendor/TradingAgents"))

import rag_chat
from rag_store import RAGStore
import ta_worker


def fake_handler(output=None):
    return SimpleNamespace(
        wfile=output or io.BytesIO(),
        send_response=Mock(),
        send_header=Mock(),
        end_headers=Mock(),
        close_connection=False,
    )


def test_fast_rag_chat_validation_and_sse_citations():
    with tempfile.TemporaryDirectory() as tmp:
        store = RAGStore(tmp)
        store.seed_demo_documents()
        eng = SimpleNamespace(enabled=False, ai={"provider": "ollama", "quick_model": "qwen", "key": ""}, rag=store)
        h = fake_handler()

        def scripted_stream(packet):
            assert packet["citations"], "Citations must be injected"
            msgs = rag_chat.build_rag_messages(packet)
            assert "[1]" in msgs[0]["content"]
            yield "结合知识库 [1]，"
            yield "0.786 是关键结构防线。"

        rag_chat.stream_rag_chat(
            h,
            eng,
            {
                "prompt": "斐波那契 0.786 回撤位怎么判断是否失效？",
                "symbol": "BTC-USDT",
                "market": "crypto",
                "timeframe": "1h",
                "chart": {"symbol": "BTC-USDT", "period": "1H", "indicators": [], "drawings": []},
            },
            stream_fn=scripted_stream,
        )
        blocks = h.wfile.getvalue().decode("utf-8").strip().split("\n\n")
        events = [(b.split("\n")[0][7:], json.loads(b.split("\n")[1][6:])) for b in blocks]
        names = [e[0] for e in events]
        assert names[0] == "started"
        assert "citations" in names
        assert names[-1] == "done"
        cit_ev = next(d for k, d in events if k == "citations")
        assert len(cit_ev["hits"]) >= 1
        assert events[-1][1]["status"] == "complete"
        store.close()


def test_rag_context_reaches_upstream_tradingagents_graph(monkeypatch, tmp_path):
    """Verify RAG citations are injected into unmodified TauricResearch/TradingAgents graph state."""
    import app
    import ta_okx_data
    from tradingagents.dataflows import router
    from tradingagents.graph import trading_graph

    spec = importlib.util.spec_from_file_location(
        "upstream_graph_test_rag", ROOT / "vendor/TradingAgents/tests/test_graph_end_to_end.py"
    )
    upstream = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(upstream)

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    upstream.offline.__wrapped__(monkeypatch, tmp_path)
    monkeypatch.setattr(
        upstream,
        "ARGS",
        dict(upstream.ARGS, symbol="BTC-USDT", ticker="BTC-USDT", curr_date=today, end_date=today, start_date=today),
    )

    class PublicOKX:
        def __init__(self, *args):
            pass

        def ticker(self, inst):
            return {"last": "100", "ts": "1780000000000"}

        def call(self, path, params):
            if path.endswith("instruments"):
                return [{"state": "live", "instId": "BTC-USDT"}]
            end = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
            return [
                [str(int((end - timedelta(days=i + 1)).timestamp() * 1000)), "100", "110", "90", "101", "1000", "0", "0", "1"]
                for i in range(300)
            ]

    monkeypatch.setattr(app, "OKX", PublicOKX)
    monkeypatch.setattr(ta_okx_data.OKXData, "news", lambda *a: "Offline news")
    model = upstream.ScriptedModel(structured=True)
    monkeypatch.setattr(trading_graph, "create_tier_client", lambda *a, **k: upstream._Client(model))

    captured = []
    orig_stream = trading_graph.TradingAgentsGraph.stream_run

    def spy_stream(self, initial, **kwargs):
        captured.append(initial["instrument_context"])
        yield from orig_stream(self, initial, **kwargs)

    monkeypatch.setattr(trading_graph.TradingAgentsGraph, "stream_run", spy_stream)

    shared_mem = tmp_path / "shared-memory" / "trading_memory.md"
    result = ta_worker.run(
        {
            "inst": "BTC-USDT",
            "region": "global",
            "environment": "demo",
            "data_dir": str(tmp_path / "job1"),
            "memory_log_path": str(shared_mem),
            "source": "symbol",
            "market": "crypto",
            "descriptor": {
                "id": "crypto:BTC-USDT",
                "symbol": "BTC-USDT",
                "market": "crypto",
                "kind": "SPOT",
                "name": "Bitcoin",
                "exchange": "OKX",
                "currency": "USDT",
                "source": "OKX",
            },
            "timeframe": "1h",
            "period": "1H",
            "rag": {
                "retrievalMode": "hybrid",
                "hits": [{"citation": 1, "title": "风控纪律手册", "section": "止损", "content": "RAG_UNIQUE_MARKER_786 跌破 0.786 立即复核"}],
            },
            "model": {
                "provider": "ollama",
                "key": "",
                "quick_model": "scripted",
                "deep_model": "scripted",
                "debate_rounds": 1,
                "risk_rounds": 1,
                "analysts": ["market", "news", "social", "fundamentals"],
            },
        },
        lambda e: None,
    )
    assert "RAG_UNIQUE_MARKER_786" in captured[0], "RAG evidence must reach TradingAgentsGraph instrument_context"
    assert result["evidence"]["rag"]["retrievalMode"] == "hybrid"
    assert result["evidence"]["memory_log_enabled"] is True
    assert shared_mem.is_file(), "Shared TradingAgents memory log must persist across runs"
    for method in ("get_stock_data", "get_indicators", "get_news"):
        router.VENDOR_METHODS[method].pop("harbor_symbol", None)


def test_app_main_aliases_sys_modules_to_prevent_problem_mismatch():
    """Launching `python app.py` (__main__) must alias sys.modules['app'] so Problem is never duplicated."""
    import subprocess
    code = (
        "import argparse, importlib.util, sys, types\n"
        "class StopMain(BaseException): pass\n"
        "argparse.ArgumentParser.parse_args = lambda self, *a, **k: (_ for _ in ()).throw(StopMain())\n"
        "spec = importlib.util.spec_from_file_location('__main__', 'app.py')\n"
        "mod = importlib.util.module_from_spec(spec)\n"
        "sys.modules['__main__'] = mod\n"
        "sys.modules.pop('app', None)\n"
        "try:\n"
        "    spec.loader.exec_module(mod)\n"
        "except StopMain:\n"
        "    pass\n"
        "import app, rag_chat, chat_bridge, live_feed\n"
        "assert app is mod and app.Problem is mod.Problem\n"
        "eng = types.SimpleNamespace(enabled=False, ai=None)\n"
        "try:\n"
        "    rag_chat.stream_rag_chat(None, eng, {'prompt': 'hi', 'symbol': '002124.SZ', 'market': 'cn', 'timeframe': '1h'})\n"
        "except mod.Problem as exc:\n"
        "    assert '配置' in str(exc)\n"
        "else:\n"
        "    raise AssertionError('Expected mod.Problem')\n"
    )
    proc = subprocess.run(
        [sys.executable, "-B", "-c", code],
        cwd=str(Path(__file__).resolve().parents[1]),
        capture_output=True,
        text=True,
        timeout=10,
    )
    assert proc.returncode == 0, proc.stderr or proc.stdout
