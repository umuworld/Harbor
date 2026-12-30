"""Unit tests for China A-share & Hong Kong market engine (TradingAgents-CN optimizations)."""
import sys
from pathlib import Path
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import cn_market


def test_symbol_normalization_and_board_rules():
    assert cn_market.normalize_cn_symbol("600519") == "600519.SS"
    assert cn_market.normalize_cn_symbol("688981") == "688981.SS"
    assert cn_market.normalize_cn_symbol("300750") == "300750.SZ"
    assert cn_market.normalize_cn_symbol("830799") == "830799.BJ"
    assert cn_market.normalize_hk_symbol("700") == "0700.HK"
    assert cn_market.normalize_hk_symbol("00700.HK") == "0700.HK"
    assert cn_market.normalize_hk_symbol("9988") == "9988.HK"

    star = cn_market.classify_cn_hk_symbol("688981.SS", "cn", "中芯国际")
    assert star["board"] == "科创板" and star["priceLimitPct"] == 0.20 and "T+1" in star["settlement"]

    chinext = cn_market.classify_cn_hk_symbol("300750.SZ", "cn", "宁德时代")
    assert chinext["board"] == "创业板" and chinext["priceLimitPct"] == 0.20

    bse = cn_market.classify_cn_hk_symbol("830799.BJ", "cn")
    assert bse["board"] == "北交所" and bse["priceLimitPct"] == 0.30

    st_stock = cn_market.classify_cn_hk_symbol("600001.SS", "cn", "*ST示例")
    assert st_stock["priceLimitPct"] == 0.05

    hk = cn_market.classify_cn_hk_symbol("0700.HK", "hk", "腾讯控股")
    assert hk["priceLimitPct"] is None and "T+0" in hk["settlement"] and hk["currency"] == "HKD"


def test_limit_up_and_blown_board_detection():
    rules = cn_market.classify_cn_hk_symbol("600519.SS", "cn", "贵州茅台")
    bars = [
        {"t": 1, "open": 100.0, "high": 101.0, "low": 99.0, "close": 100.0, "volume": 1000, "confirmed": True},
        {"t": 2, "open": 102.0, "high": 110.0, "low": 101.0, "close": 110.0, "volume": 2000, "confirmed": True},
        {"t": 3, "open": 112.0, "high": 121.0, "low": 111.0, "close": 121.0, "volume": 2500, "confirmed": True},
    ]
    res = cn_market.analyze_limit_moves(bars, rules)
    assert res["state"] == "limit_up"
    assert res["limitUpPrice"] == 121.0
    assert res["limitUpStreak"] == 2

    blown_bars = bars[:-1] + [
        {"t": 3, "open": 112.0, "high": 121.0, "low": 111.0, "close": 115.0, "volume": 3000, "confirmed": True}
    ]
    blown = cn_market.analyze_limit_moves(blown_bars, rules)
    assert blown["state"] == "blown_limit_up"


def test_eastmoney_qfq_kline_and_cn_agent_context():
    fake_payload = {
        "data": {
            "name": "贵州茅台",
            "preKPrice": 1500.0,
            "klines": [
                "2026-12-15,1500.0,1520.0,1525.0,1495.0,25000,0,0,0,0,0",
                "2026-12-16,1520.0,1540.0,1550.0,1515.0,30000,0,0,0,0,0",
                "2026-12-17,1540.0,1560.0,1565.0,1535.0,28000,0,0,0,0,0",
            ],
        }
    }
    row = {"symbol": "600519.SS", "market": "cn", "name": "贵州茅台"}
    res = cn_market.fetch_eastmoney_kline(row, period="1Dutc", adjust="qfq", fetcher=lambda *a: fake_payload)
    assert res["instId"] == "600519.SS"
    assert "前复权" in res["source"]
    assert len(res["candles"]) == 3 and res["candles"][-1]["close"] == 1560.0
    assert res["cnRules"]["board"] == "沪市主板"

    fake_snap = lambda r: {
        "source": "东方财富实时快照",
        "peDynamic": 22.5,
        "pb": 8.1,
        "turnoverRatePct": 0.42,
        "volumeRatio": 1.15,
        "totalMarketCap": 1.95e12,
    }
    ctx, ev = cn_market.build_cn_agent_context(row, res["candles"], snapshot_fetcher=fake_snap)
    assert "T+1" in ctx and "±10%" in ctx and "PE(动)=22.5" in ctx
    assert ev["cn_snapshot_source"] == "东方财富实时快照"


def test_hk_search_normalization_and_briefing_topic():
    import market_data
    import symbols as sym_mod
    import ta_bridge

    assert market_data.normalize_symbol("700", "hk") == "0700.HK"
    assert market_data.normalize_symbol("688981", "cn") == "688981.SS"
    assert market_data.normalize_symbol("830799", "cn") == "830799.BJ"

    s = sym_mod.Symbols()
    hk_hits = s.search("tengxun", "hk")["items"]
    assert any(r["symbol"] == "0700.HK" and r["currency"] == "HKD" for r in hk_hits)

    cn_hits = s.search("zhongxin", "cn")["items"]
    assert any(r["symbol"] == "688981.SS" for r in cn_hits)

    # Default briefing topics stay at 6, while ^HSI is allowed when explicitly requested
    assert len(ta_bridge.briefing_topics(None)) == 6
    assert ta_bridge.briefing_topics(["000001.SS", "^HSI"]) == ["000001.SS", "^HSI"]
    with pytest.raises(ValueError):
        ta_bridge.briefing_topics(["SPY"] * 7)


def test_eastmoney_and_sina_full_a_share_search_and_bse_92():
    from unittest.mock import patch
    import symbols as sym_mod

    # BSE 92xxxx & ETFs normalize correctly while invalid codes still fail
    assert cn_market.normalize_cn_symbol("920185") == "920185.BJ"
    assert cn_market.eastmoney_secid("920185.BJ", "cn") == "0.920185"
    assert cn_market.normalize_cn_symbol("510300") == "510300.SS"
    assert cn_market.eastmoney_secid("510300.SS", "cn") == "1.510300"

    seen_urls = []
    def fake_em_fetch(url, headers, timeout):
        seen_urls.append(url)
        return {
            "QuotationCodeTable": {
                "Data": [
                    {"Code": "002124", "Name": "天邦食品", "PinYin": "TBSP", "Classify": "AStock", "SecurityTypeName": "深A", "MktNum": "0"},
                    {"Code": "920185", "Name": "贝特瑞", "PinYin": "BTR", "Classify": "NEEQ", "SecurityTypeName": "京A", "MktNum": "0"},
                    {"Code": "510300", "Name": "沪深300ETF", "PinYin": "HS300ETF", "Classify": "Fund", "SecurityTypeName": "基金", "MktNum": "1"},
                    {"Code": "00700", "Name": "腾讯控股", "PinYin": "TXKG", "Classify": "HK", "SecurityTypeName": "港股", "MktNum": "116"},
                    {"Code": "TME", "Name": "腾讯音乐", "PinYin": "TXYY", "Classify": "UsStock", "JYS": "NYSE", "MktNum": "106"},
                ]
            }
        }

    cn_only = cn_market.search_eastmoney_symbols("002124.SZ", market="cn", fetcher=fake_em_fetch)
    assert "input=002124&" in seen_urls[-1]
    assert [r[0] for r in cn_only] == ["002124.SZ", "920185.BJ", "510300.SS"]

    hk_only = cn_market.search_eastmoney_symbols("腾讯", market="hk", fetcher=fake_em_fetch)
    assert hk_only[0][0] == "0700.HK" and hk_only[0][1] == "hk"

    # Sina fallback parsing
    sina_raw = 'var suggestvalue="天邦食品,11,002124,sz002124,天邦食品,tbsp,天邦食品,99;腾讯控股,31,00700,00700,腾讯控股,txkg";'
    sina_cn = cn_market.search_sina_symbols("天邦食品", market="cn", fetcher=lambda u: sina_raw)
    assert sina_cn[0][0] == "002124.SZ" and sina_cn[0][2] == "天邦食品"

    # Symbols.search finds non-seed A-share '天邦食品' and isn't blocked by commodity '黄金'
    s = sym_mod.Symbols()
    with patch("cn_market.search_cn_hk_symbols", return_value=[("002124.SZ", "cn", "天邦食品", "SZSE", "002124 TBSP")]):
        res = s.search("天邦食品", "cn")
        assert res["items"] and res["items"][0]["symbol"] == "002124.SZ"
        assert res["items"][0]["name"] == "天邦食品"
        resolved = s.resolve("002124", "cn")
        assert resolved["symbol"] == "002124.SZ"

    with patch("cn_market.search_cn_hk_symbols", return_value=[("600547.SS", "cn", "山东黄金", "SSE", "600547 SDHJ")]) as mocked:
        gold_cn = s.search("黄金", "cn")
        assert mocked.called
        assert any(r["symbol"] == "600547.SS" for r in gold_cn["items"])
    s.pool.shutdown()


def test_eastmoney_kline_open24h_uses_previous_day_close():
    # preKPrice is window-start close (1000.0), while yesterday's close is 1540.0
    fake_payload = {
        "data": {
            "name": "贵州茅台",
            "preKPrice": 1000.0,
            "klines": [
                "2026-12-15,1500.0,1520.0,1525.0,1495.0,25000,0,0,0,0,0",
                "2026-12-16,1520.0,1540.0,1550.0,1515.0,30000,0,0,0,0,0",
                "2026-12-17,1540.0,1560.0,1565.0,1535.0,28000,0,0,0,0,0",
            ],
        }
    }
    row = {"symbol": "600519.SS", "market": "cn", "name": "贵州茅台"}
    res = cn_market.fetch_eastmoney_kline(row, period="1Dutc", adjust="qfq", fetcher=lambda *a: fake_payload)
    assert res["ticker"]["open24h"] == 1540.0
    assert res["ticker"]["last"] == 1560.0


def test_tencent_qfq_pagination_and_sina_deep_intraday():
    from datetime import datetime, timedelta
    row = {"symbol": "002124.SZ", "market": "cn", "name": "天邦食品"}

    # Build 400 synthetic daily rows for Tencent QFQ initial page + older page
    base = datetime(2025, 1, 1)
    page1_rows = [
        [(base + timedelta(days=i)).strftime("%Y-%m-%d"), "2.00", "2.05", "2.10", "1.95", "10000"]
        for i in range(400)
    ]
    seen_urls = []
    def fake_qq(url, headers, timeout):
        seen_urls.append(url)
        return {"data": {"sz002124": {"qfqday": page1_rows}}}

    res = cn_market.fetch_tencent_fqkline(row, period="1Dutc", adjust="qfq", fetcher=fake_qq)
    assert "腾讯财经 · 前复权" in res["source"]
    assert len(res["candles"]) == 300
    assert len(res["allCandles"]) == 400

    # Paginate with before cursor -> passes YYYY-MM-DD end date to Tencent
    cursor = res["candles"][0]["t"]
    older_page = cn_market.fetch_tencent_fqkline(row, period="1Dutc", adjust="qfq", before=cursor, fetcher=fake_qq)
    assert "param=sz002124,day,,2025-" in seen_urls[-1]
    assert len(older_page["candles"]) == 100
    assert all(c["t"] < cursor for c in older_page["candles"])

    # Sina intraday 1H parses 500 bars cleanly and slices 300 + older 200
    sina_bars = [
        {
            "day": (datetime(2026, 1, 1, 10, 30) + timedelta(hours=i)).strftime("%Y-%m-%d %H:%M:%S"),
            "open": "2.00", "high": "2.10", "low": "1.95", "close": "2.05", "volume": "50000",
        }
        for i in range(500)
    ]
    s_res = cn_market.fetch_sina_kline(row, period="1H", fetcher=lambda u: sina_bars)
    assert len(s_res["candles"]) == 300 and len(s_res["allCandles"]) == 500
    s_older = cn_market.fetch_sina_kline(row, period="1H", before=s_res["candles"][0]["t"], fetcher=lambda u: sina_bars)
    assert len(s_older["candles"]) == 200 and s_older["hasMore"] is False
