"""Unit tests for free real-time streaming: OKX WS parsers, CN/HK quote sessions, intraday periods, and SSE relay."""
import io
import json
import sys
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import Mock, patch

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import cn_market
import live_feed
from market_data import MarketData

BJ_TZ = timezone(timedelta(hours=8))


def test_okx_ws_ticker_and_candle_parsers():
    ticker_msg = {
        "arg": {"channel": "tickers", "instId": "BTC-USDT"},
        "data": [{"instId": "BTC-USDT", "last": "47251.4", "open24h": "44941.3", "ts": "1798011525366"}],
    }
    parsed = live_feed.parse_okx_ws_ticker(ticker_msg, "BTC-USDT")
    assert parsed == {"last": 47251.4, "open24h": 44941.3, "ts": 1798011525366}
    assert live_feed.parse_okx_ws_ticker(ticker_msg, "ETH-USDT") is None
    assert live_feed.parse_okx_ws_ticker({"event": "subscribe"}, "BTC-USDT") is None

    candle_msg = {
        "arg": {"channel": "candle5m", "instId": "BTC-USDT"},
        "data": [["1798011480000", "47252.0", "47258.9", "47237.9", "47251.4", "10.18", "0", "0", "0"]],
    }
    bar = live_feed.parse_okx_ws_candle(candle_msg, "BTC-USDT", "5m")
    assert bar == {
        "t": 1798011480000,
        "open": 47252.0,
        "high": 47258.9,
        "low": 47237.9,
        "close": 47251.4,
        "volume": 10.18,
        "confirmed": False,
    }
    # Wrong period or broken OHLC rejected
    assert live_feed.parse_okx_ws_candle(candle_msg, "BTC-USDT", "1H") is None
    bad_candle = {
        "arg": {"channel": "candle5m", "instId": "BTC-USDT"},
        "data": [["1798011480000", "47252.0", "47000.0", "47237.9", "47251.4", "10.18", "0", "0", "0"]],
    }
    assert live_feed.parse_okx_ws_candle(bad_candle, "BTC-USDT", "5m") is None


def test_market_session_status_and_sina_fallback():
    # Wednesday 10:15 Beijing -> CN open (3s), HK open (5s delayed)
    open_dt = datetime(2026, 12, 23, 10, 15, tzinfo=BJ_TZ)
    cn_open = cn_market.market_session_status("cn", now=open_dt)
    assert cn_open["session"] == "open" and cn_open["intervalSeconds"] == 3 and cn_open["delayed"] is False
    hk_open = cn_market.market_session_status("hk", now=open_dt)
    assert hk_open["session"] == "open" and hk_open["intervalSeconds"] == 5 and hk_open["delayed"] is True

    # Wednesday 12:10 Beijing -> CN lunch (30s), HK lunch (30s)
    lunch_dt = datetime(2026, 12, 23, 12, 10, tzinfo=BJ_TZ)
    assert cn_market.market_session_status("cn", now=lunch_dt)["session"] == "lunch"
    assert cn_market.market_session_status("cn", now=lunch_dt)["intervalSeconds"] == 30

    # Saturday 10:15 Beijing -> closed weekend
    sat_dt = datetime(2026, 12, 26, 10, 15, tzinfo=BJ_TZ)
    assert cn_market.market_session_status("cn", now=sat_dt)["session"] == "closed"
    assert cn_market.market_session_status("crypto", now=sat_dt)["session"] == "open"

    # Sina quote fallback when Eastmoney raises
    sina_line = (
        'var hq_str_sz002124="天邦食品,1.920,1.920,1.880,1.930,1.860,1.880,1.890,'
        '44365253,83857252.170,77400,1.880,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-23,14:55:00,00,";'
    )
    row = {"symbol": "002124.SZ", "market": "cn", "name": "天邦食品"}
    q = cn_market.fetch_cn_hk_quote(
        row,
        em_fetcher=lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("em down")),
        sina_fetcher=lambda url: sina_line,
    )
    assert q["source"] == "新浪财经实时快照"
    assert q["last"] == 1.88 and q["preClose"] == 1.92
    assert q["changePct"] == -2.08


def test_intraday_periods_and_public_fast_quote():
    e = Mock()
    e.region = "global"
    e.connected = False
    e.market.return_value = {"instId": "BTC-USDT", "period": "5m", "environment": "live", "candles": [{"t": 1}]}
    e.symbols.resolve.return_value = {"symbol": "002124.SZ", "market": "cn", "name": "天邦食品", "kind": "", "currency": "CNY"}
    e.symbols.fast_quote.return_value = {
        "instId": "002124.SZ",
        "environment": "public",
        "ticker": {"last": 1.88, "open24h": 1.92, "ts": 1798011258000},
        "changeBasis": "previousClose",
        "source": "东方财富实时快照",
        "currency": "CNY",
        "session": "open",
        "sessionLabel": "A股盘中实时 · 3s",
        "intervalSeconds": 3,
        "delayed": False,
    }
    md = MarketData(e)
    for tf in ("1m", "5m", "15m"):
        md.kline("BTC-USDT", "crypto", tf)
    assert e.market.call_count == 3

    cn_q = md.quote("002124", "cn")
    assert cn_q["instId"] == "002124.SZ"
    assert cn_q["ticker"]["last"] == 1.88
    assert cn_q["session"] == "open"


def test_sse_stream_market_emits_status_and_ticker():
    buf = io.BytesIO()
    handler = Mock()
    handler.wfile = buf
    handler.server = Mock()
    handler.server._BaseServer__shutdown_request = False

    engine = Mock()
    engine.region = "global"
    engine.connected = False
    engine.symbols.resolve.return_value = {"symbol": "002124.SZ", "market": "cn", "name": "天邦食品", "kind": "", "currency": "CNY"}
    engine.market_data.quote.return_value = {
        "instId": "002124.SZ",
        "environment": "public",
        "ticker": {"last": 1.88, "open24h": 1.92, "ts": 1798011258000},
        "changeBasis": "previousClose",
        "source": "东方财富实时快照",
        "currency": "CNY",
        "turnoverRatePct": 2.25,
        "volumeRatio": 1.12,
    }

    stop = threading.Event()
    live_feed.stream_market(handler, engine, "002124", "cn", "5m", max_events=2, stop_event=stop)
    text = buf.getvalue().decode("utf-8")
    assert "event: status" in text
    assert "event: ticker" in text
    assert '"instId": "002124.SZ"' in text
    assert '"turnoverRatePct": 2.25' in text


def test_resolve_http_proxy_ignores_socks_only():
    with patch("urllib.request.getproxies", return_value={"http": "http://127.0.0.1:7897", "https": "http://127.0.0.1:7897", "socks": "socks5://127.0.0.1:7897"}):
        assert live_feed.resolve_http_proxy() == "http://127.0.0.1:7897"
    with patch("urllib.request.getproxies", return_value={"socks": "socks5://127.0.0.1:7897"}):
        assert live_feed.resolve_http_proxy() is None
