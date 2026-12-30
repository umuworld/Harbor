"""China A-share & Hong Kong market intelligence, QFQ kline adapters, and rule engine.

Inspired by hsliuping/TradingAgents-CN optimizations while preserving Harbor's
read-only research boundary and unmodified upstream TauricResearch/TradingAgents core.
"""
import json
import math
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta

BJ_TZ = timezone(timedelta(hours=8))

# Curated A-share (Main / ChiNext / STAR) & Hong Kong flagship stocks with pinyin aliases
CN_HK_EXTRA_SEEDS = [
    # A-share STAR Market (科创板 ±20%) & ChiNext (创业板 ±20%) & Main Board (±10%)
    ("688981.SS", "cn", "中芯国际（科创板）", "SSE-STAR", "zhongxinguoji zxgj smic kechuang"),
    ("688256.SS", "cn", "寒武纪（科创板）", "SSE-STAR", "hanwuji hwj cambricon kechuang"),
    ("688041.SS", "cn", "海光信息（科创板）", "SSE-STAR", "haiguangxinxi hgxx kechuang"),
    ("300059.SZ", "cn", "东方财富（创业板）", "SZSE-ChiNext", "dongfangcaifu dfcf eastmoney chuangye"),
    ("300760.SZ", "cn", "迈瑞医疗（创业板）", "SZSE-ChiNext", "mairuiyiliao mryl chuangye"),
    ("300308.SZ", "cn", "中际旭创（创业板）", "SZSE-ChiNext", "zhongjixuchuang zjxc chuangye"),
    ("601398.SS", "cn", "工商银行", "SSE", "gongshangyinhang gsyh icbc"),
    ("600938.SS", "cn", "中国海油", "SSE", "zhongguohaiyou zghy cnooc"),
    ("000333.SZ", "cn", "美的集团", "SZSE", "meidijituan mdjt midea"),
    ("002475.SZ", "cn", "立讯精密", "SZSE", "lixunjingmi lxjm luxshare"),
    ("601012.SS", "cn", "隆基绿能", "SSE", "longjilvneng ljln longi"),
    ("600276.SS", "cn", "恒瑞医药", "SSE", "hengruiyiyao hryy"),
    ("601899.SS", "cn", "紫金矿业", "SSE", "zijinkuangye zjky"),
    ("600900.SS", "cn", "长江电力", "SSE", "changjiangdianli cjdl"),
    # Hong Kong Flagships (HKEX · T+0 · 无涨跌停)
    ("0700.HK", "hk", "腾讯控股 Tencent", "HKEX", "tengxun tx 00700 tencent"),
    ("9988.HK", "hk", "阿里巴巴-W Alibaba", "HKEX", "alibaba albb 09988 baba"),
    ("3690.HK", "hk", "美团-W Meituan", "HKEX", "meituan mt 03690"),
    ("1810.HK", "hk", "小米集团-W Xiaomi", "HKEX", "xiaomi xm 01810"),
    ("0981.HK", "hk", "中芯国际（港股）SMIC", "HKEX", "zhongxinguoji zxgj 00981 smic"),
    ("1211.HK", "hk", "比亚迪股份 BYD", "HKEX", "biyadi byd 01211"),
    ("9618.HK", "hk", "京东集团-SW JD", "HKEX", "jingdong jd 09618"),
    ("9888.HK", "hk", "百度集团-SW Baidu", "HKEX", "baidu bd 09888"),
    ("0941.HK", "hk", "中国移动 China Mobile", "HKEX", "zhongguoyidong zgyd 00941"),
    ("0883.HK", "hk", "中国海洋石油 CNOOC", "HKEX", "zhongguohaiyou zghy 00883 cnooc"),
    ("2318.HK", "hk", "中国平安（港股）Ping An", "HKEX", "zhongguopingan zgpa 02318"),
    ("3033.HK", "hk", "南方恒生科技 ETF", "HKEX", "hengshengkeji hskj hstech 03033"),
]

EM_PERIODS = {
    "1m": ("1", 60),
    "5m": ("5", 300),
    "15m": ("15", 900),
    "1H": ("60", 3600),
    "4H": ("60", 14400),
    "1Dutc": ("101", 86400),
    "3Dutc": ("101", 259200),
    "1Wutc": ("102", 604800),
    "1Mutc": ("103", 2678400),
}

EM_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    "Referer": "https://quote.eastmoney.com/",
    "Accept": "application/json, text/plain, */*",
}


def normalize_cn_symbol(symbol):
    """Normalize A-share / ETF 6-digit code to .SS / .SZ / .BJ."""
    s = str(symbol or "").strip().upper()
    if re.fullmatch(r"\d{6}\.(SS|SZ|BJ)", s):
        return s
    if re.fullmatch(r"\d{6}\.SH", s):
        return s[:-3] + ".SS"
    if re.fullmatch(r"\d{6}", s):
        if s.startswith(("92", "8", "4")):
            return s + ".BJ"
        if s.startswith(("6", "51", "56", "58", "90")):
            return s + ".SS"
        if s.startswith(("0", "3", "15", "16")):
            return s + ".SZ"
        raise ValueError("暂不支持该 A 股代码前缀，请输入带交易所后缀的完整代码")
    return s


def normalize_hk_symbol(symbol):
    """Normalize HKEX code: 700 / 00700 / 0700.HK -> canonical 4-digit (or 5-digit if >=10000) .HK."""
    s = str(symbol or "").strip().upper()
    m = re.fullmatch(r"0*(\d{1,5})(?:\.HK)?", s)
    if m:
        digits = m.group(1)
        code = digits.zfill(4) if len(digits) <= 4 else digits
        return code + ".HK"
    if re.fullmatch(r"\d{4,5}\.HK", s):
        return s
    raise ValueError("港股代码格式应为 4–5 位数字（如 0700.HK 或 9988）")


def classify_cn_hk_symbol(symbol, market, name=""):
    """Return structured Chinese/Hong Kong trading rules for board, T+1/T+0, price limits, and benchmark."""
    sym = str(symbol or "").strip().upper()
    is_st = bool(re.search(r"(^|\s)\*?ST", str(name or ""), re.I))
    if market == "hk" or sym.endswith(".HK"):
        return {
            "market": "hk",
            "board": "港股主板（HKEX）",
            "settlement": "T+0 回转交易",
            "priceLimitPct": None,
            "priceLimitLabel": "无涨跌停限制（受市场波动调节机制 VCM 约束）",
            "tradingHours": "09:30–12:00 / 13:00–16:00 北京时间",
            "currency": "HKD",
            "benchmark": "恒生指数 (^HSI) / 恒生科技",
            "lotRule": "按每只股票指定每手股数交易",
            "notes": "港股采用 T+0 制度且无涨跌停保护，需关注南向港股通资金流向、汇率波动及美股/中概隔夜联动风险。",
        }
    code = sym.split(".")[0]
    if sym.endswith(".BJ") or code.startswith(("8", "4", "92")):
        limit = 0.30
        board = "北交所"
        benchmark = "北证 50"
    elif code.startswith("688"):
        limit = 0.20
        board = "科创板"
        benchmark = "科创 50"
    elif code.startswith(("300", "301")):
        limit = 0.20
        board = "创业板"
        benchmark = "创业板指 (399006.SZ)"
    elif sym.endswith(".SS") or code.startswith("6"):
        limit = 0.05 if is_st else 0.10
        board = "沪市主板（ST）" if is_st else "沪市主板"
        benchmark = "上证综指 (000001.SS) / 沪深 300"
    else:
        limit = 0.05 if is_st else 0.10
        board = "深市主板（ST）" if is_st else "深市主板"
        benchmark = "深证成指 (399001.SZ) / 沪深 300"
    pct_label = f"±{int(limit * 100)}%"
    return {
        "market": "cn",
        "board": board,
        "settlement": "T+1 交收（当日买入次一交易日方可卖出）",
        "priceLimitPct": limit,
        "priceLimitLabel": f"涨跌停幅度 {pct_label}",
        "tradingHours": "09:30–11:30 / 13:00–15:00 北京时间",
        "currency": "CNY",
        "benchmark": benchmark,
        "lotRule": "买入以 100 股（1 手）为单位，科创板 200 股起",
        "notes": f"A 股 {board}实行 T+1 与 {pct_label} 涨跌停限制；封板时流动性可能枯竭，隔夜政策/财报/减持公告风险需纳入风控。",
    }


def eastmoney_secid(symbol, market):
    """Map normalized symbol to Eastmoney secid (1=SH, 0=SZ/BJ, 116=HK)."""
    sym = str(symbol or "").strip().upper()
    if market == "hk" or sym.endswith(".HK"):
        code = sym.split(".")[0].zfill(5)
        return f"116.{code}"
    code = sym.split(".")[0]
    if sym.endswith(".BJ") or code.startswith(("92", "8", "4")):
        return f"0.{code}"
    if sym.endswith(".SS") or code.startswith(("6", "51", "56", "58")):
        return f"1.{code}"
    return f"0.{code}"


def _finite(val):
    try:
        if val in (None, "", "-", "--"):
            return None
        n = float(val)
        return n if math.isfinite(n) else None
    except (ValueError, TypeError):
        return None


def _http_get_json(url, headers=None, timeout=6):
    req = urllib.request.Request(url, headers=headers or EM_HEADERS, method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read(4_000_000).decode("utf-8"))


def _aggregate_bars(bars, group_seconds):
    """Aggregate 1H->4H or 1D->3D preserving OHLCV invariants."""
    if not bars:
        return []
    buckets = {}
    ms = group_seconds * 1000
    for c in bars:
        key = (c["t"] // ms) * ms
        cur = buckets.get(key)
        if cur is None:
            buckets[key] = dict(c, t=key)
        else:
            cur["high"] = max(cur["high"], c["high"])
            cur["low"] = min(cur["low"], c["low"])
            cur["close"] = c["close"]
            cur["volume"] += c["volume"]
            cur["confirmed"] = c["confirmed"]
    return [buckets[k] for k in sorted(buckets)]


def _build_kline_result(row, period, candles, source, adjust="qfq", name="", pre_close_fallback=None):
    """Build normalized chart payload while keeping full allCandles for deep pagination."""
    last_day = datetime.fromtimestamp(candles[-1]["t"] / 1000, tz=BJ_TZ).date()
    prev_day_bar = next(
        (c for c in reversed(candles[:-1]) if datetime.fromtimestamp(c["t"] / 1000, tz=BJ_TZ).date() < last_day),
        None,
    )
    pre_close = (
        prev_day_bar["close"]
        if prev_day_bar is not None
        else (candles[-2]["close"] if len(candles) >= 2 else pre_close_fallback)
    )
    last_px = candles[-1]["close"]
    rules = classify_cn_hk_symbol(row["symbol"], row["market"], name or row.get("name", ""))
    limit_info = analyze_limit_moves(candles, rules, pre_close)
    return {
        "instId": row["symbol"],
        "environment": "public",
        "period": period,
        "timezone": "UTC",
        "source": source,
        "adjust": adjust,
        "currency": rules["currency"],
        "ticker": {"last": last_px, "open24h": pre_close, "ts": candles[-1]["t"]},
        "candles": candles[-300:],
        "allCandles": candles,
        "bar": str(candles[-1]["t"]),
        "cnRules": rules,
        "limitStatus": limit_info,
    }


def fetch_eastmoney_kline(row, period="1Dutc", adjust="qfq", before=None, fetcher=_http_get_json):
    """Fetch A-share / HKEX OHLCV from Eastmoney public endpoint with QFQ/HFQ/unadjusted and cursor support."""
    if period not in EM_PERIODS:
        raise ValueError("不支持的图表周期")
    klt, duration = EM_PERIODS[period]
    fqt_map = {"qfq": "1", "hfq": "2", "none": "0"}
    fqt = fqt_map.get(adjust, "1")
    secid = eastmoney_secid(row["symbol"], row["market"])
    lmt = 1000
    end_str = (
        datetime.fromtimestamp(before / 1000, tz=BJ_TZ).strftime("%Y%m%d")
        if before is not None
        else "20500101"
    )
    params = urllib.parse.urlencode(
        {
            "secid": secid,
            "klt": klt,
            "fqt": fqt,
            "end": end_str,
            "lmt": str(lmt),
            "fields1": "f1,f2,f3,f4,f5,f6",
            "fields2": "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61",
        }
    )
    url = f"https://push2his.eastmoney.com/api/qt/stock/kline/get?{params}"
    payload = fetcher(url, EM_HEADERS, 6)
    data = (payload or {}).get("data") or {}
    klines = data.get("klines") or []
    if not klines:
        raise ValueError("东方财富未返回该标的 K 线")

    now_ms = int(time.time() * 1000)
    candles = []
    for line in klines:
        parts = str(line).split(",")
        if len(parts) < 6:
            continue
        dt_str = parts[0].strip()
        try:
            if len(dt_str) == 10:
                dt = datetime.strptime(dt_str, "%Y-%m-%d").replace(tzinfo=BJ_TZ)
            else:
                dt = datetime.strptime(dt_str, "%Y-%m-%d %H:%M").replace(tzinfo=BJ_TZ)
            t_ms = int(dt.timestamp() * 1000)
        except ValueError:
            continue
        o, c, h, l, v = (_finite(parts[i]) for i in (1, 2, 3, 4, 5))
        if any(x is None for x in (o, c, h, l, v)) or min(o, c, h, l) <= 0 or v < 0 or h < max(o, c, l) or l > min(o, c, h):
            continue
        candles.append(
            {
                "t": t_ms,
                "open": o,
                "high": h,
                "low": l,
                "close": c,
                "volume": v,
                "confirmed": (t_ms + duration * 1000) <= now_ms,
            }
        )
    candles = sorted({c["t"]: c for c in candles}.values(), key=lambda x: x["t"])
    if period in ("4H", "3Dutc"):
        candles = _aggregate_bars(candles, duration)
    if not candles:
        raise ValueError("东方财富未解析到有效 K 线")

    if before is not None:
        older = [c for c in candles if c["t"] < before]
        return {
            "instId": row["symbol"],
            "environment": "public",
            "period": period,
            "candles": older[-300:],
            "allCandles": older,
            "hasMore": len(older) > 300 or len(klines) >= lmt - 10,
        }

    adj_label = {"qfq": "前复权", "hfq": "后复权", "none": "不复权"}.get(adjust, "前复权")
    rules = classify_cn_hk_symbol(row["symbol"], row["market"], data.get("name") or row.get("name", ""))
    return _build_kline_result(
        row,
        period,
        candles,
        source=f"东方财富 · {adj_label} · {rules['board']}",
        adjust=adjust,
        name=data.get("name") or row.get("name", ""),
        pre_close_fallback=_finite(data.get("preKPrice")),
    )


QQ_HEADERS = {
    "User-Agent": EM_HEADERS["User-Agent"],
    "Referer": "https://gu.qq.com/",
    "Accept": "application/json, text/plain, */*",
}


def fetch_tencent_fqkline(row, period="1Dutc", adjust="qfq", before=None, fetcher=_http_get_json):
    """Fetch deep QFQ daily/weekly/monthly OHLCV for CN/HK via Tencent Finance with full IPO pagination."""
    period_map = {
        "1Dutc": ("day", 86400),
        "3Dutc": ("day", 259200),
        "1Wutc": ("week", 604800),
        "1Mutc": ("month", 2678400),
    }
    if period not in period_map:
        raise ValueError("腾讯前复权接口仅支持日/周/月周期")
    kind, duration = period_map[period]
    code = _sina_code(row["symbol"], row["market"])
    adj = adjust if adjust in ("qfq", "hfq") else "qfq"
    end_date = (
        datetime.fromtimestamp(before / 1000, tz=BJ_TZ).strftime("%Y-%m-%d")
        if before is not None
        else ""
    )
    page_size = 640
    url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={code},{kind},,{end_date},{page_size},{adj}"
    payload = fetcher(url, QQ_HEADERS, 6)
    d = ((payload or {}).get("data") or {}).get(code) or {}
    raw_rows = d.get(f"{adj}{kind}") or d.get(kind) or []
    if not isinstance(raw_rows, list) or not raw_rows:
        raise ValueError("腾讯行情未返回该标的 K 线")

    now_ms = int(time.time() * 1000)
    candles = []
    for parts in raw_rows:
        if not isinstance(parts, (list, tuple)) or len(parts) < 6:
            continue
        dt_str = str(parts[0]).strip()[:10]
        try:
            dt = datetime.strptime(dt_str, "%Y-%m-%d").replace(tzinfo=BJ_TZ)
            t_ms = int(dt.timestamp() * 1000)
        except ValueError:
            continue
        o, c, h, l, v = (_finite(parts[i]) for i in (1, 2, 3, 4, 5))
        if any(x is None for x in (o, c, h, l, v)) or min(o, c, h, l) <= 0 or v < 0 or h < max(o, c, l) or l > min(o, c, h):
            continue
        candles.append(
            {
                "t": t_ms,
                "open": o,
                "high": h,
                "low": l,
                "close": c,
                "volume": v,
                "confirmed": (t_ms + duration * 1000) <= now_ms,
            }
        )
    candles = sorted({c["t"]: c for c in candles}.values(), key=lambda x: x["t"])
    if period == "3Dutc":
        candles = _aggregate_bars(candles, duration)
    if len(candles) < (2 if before is None else 1):
        raise ValueError("腾讯行情有效 K 线不足")

    if before is not None:
        older = [c for c in candles if c["t"] < before]
        return {
            "instId": row["symbol"],
            "environment": "public",
            "period": period,
            "candles": older[-300:],
            "allCandles": older,
            "hasMore": len(older) > 300 or len(raw_rows) >= page_size - 20,
        }

    adj_label = "前复权" if adj == "qfq" else "后复权"
    rules = classify_cn_hk_symbol(row["symbol"], row["market"], row.get("name", ""))
    res = _build_kline_result(
        row,
        period,
        candles,
        source=f"腾讯财经 · {adj_label} · {rules['board']}",
        adjust=adj,
        name=row.get("name", ""),
    )
    res["canPaginateRemote"] = len(raw_rows) >= page_size - 20
    return res


def fetch_sina_kline(row, period="1H", before=None, fetcher=None):
    """Fetch deep A-share intraday & daily OHLCV (up to 1,023 bars) from Sina Finance."""
    if row.get("market") != "cn":
        raise ValueError("新浪 K 线仅支持 A 股")
    scale_map = {
        "5m": ("5", 300),
        "15m": ("15", 900),
        "1H": ("60", 3600),
        "4H": ("60", 14400),
        "1Dutc": ("240", 86400),
        "3Dutc": ("240", 259200),
    }
    if period not in scale_map:
        raise ValueError("新浪 K 线不支持此周期")
    scale, duration = scale_map[period]
    code = _sina_code(row["symbol"], "cn")
    url = f"https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol={code}&scale={scale}&ma=no&datalen=1023"
    if fetcher is not None:
        arr = fetcher(url)
    else:
        req = urllib.request.Request(
            url,
            headers={"User-Agent": EM_HEADERS["User-Agent"], "Referer": "https://finance.sina.com.cn/"},
        )
        with urllib.request.urlopen(req, timeout=6) as resp:
            arr = json.loads(resp.read().decode("utf-8", errors="ignore"))
    if not isinstance(arr, list) or not arr:
        raise ValueError("新浪行情未返回该标的 K 线")

    now_ms = int(time.time() * 1000)
    candles = []
    for item in arr:
        if not isinstance(item, dict):
            continue
        dt_str = str(item.get("day") or "").strip()
        try:
            if len(dt_str) == 10:
                dt = datetime.strptime(dt_str, "%Y-%m-%d").replace(tzinfo=BJ_TZ)
            elif len(dt_str) == 16:
                dt = datetime.strptime(dt_str, "%Y-%m-%d %H:%M").replace(tzinfo=BJ_TZ)
            else:
                dt = datetime.strptime(dt_str[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=BJ_TZ)
            t_ms = int(dt.timestamp() * 1000)
        except ValueError:
            continue
        o, h, l, c, v = (_finite(item.get(k)) for k in ("open", "high", "low", "close", "volume"))
        if any(x is None for x in (o, h, l, c, v)) or min(o, h, l, c) <= 0 or v < 0 or h < max(o, c, l) or l > min(o, c, h):
            continue
        candles.append(
            {
                "t": t_ms,
                "open": o,
                "high": h,
                "low": l,
                "close": c,
                "volume": v,
                "confirmed": (t_ms + duration * 1000) <= now_ms,
            }
        )
    candles = sorted({c["t"]: c for c in candles}.values(), key=lambda x: x["t"])
    if period in ("4H", "3Dutc"):
        candles = _aggregate_bars(candles, duration)
    if not candles:
        raise ValueError("新浪行情未解析到有效 K 线")

    if before is not None:
        older = [c for c in candles if c["t"] < before]
        return {
            "instId": row["symbol"],
            "environment": "public",
            "period": period,
            "candles": older[-300:],
            "allCandles": older,
            "hasMore": len(older) > 300,
        }

    rules = classify_cn_hk_symbol(row["symbol"], row["market"], row.get("name", ""))
    return _build_kline_result(
        row,
        period,
        candles,
        source=f"新浪财经 · {rules['board']}",
        adjust="none",
        name=row.get("name", ""),
    )


def fetch_eastmoney_snapshot(row, fetcher=_http_get_json):
    """Fetch CN/HK real-time valuation & microstructure metrics (PE, PB, market cap, turnover, volume ratio)."""
    secid = eastmoney_secid(row["symbol"], row["market"])
    # f43 last, f58 name, f60 preClose, f86 update unix ts(s), f116 totalCap, f117 floatCap, f162 PE(dyn), f167 PB, f168 turnover%, f50 volRatio, f51 limitUp, f52 limitDown
    params = urllib.parse.urlencode(
        {
            "secid": secid,
            "fltt": "2",
            "invt": "2",
            "fields": "f43,f50,f51,f52,f58,f60,f86,f116,f117,f162,f167,f168,f170",
        }
    )
    url = f"https://push2.eastmoney.com/api/qt/stock/get?{params}"
    payload = fetcher(url, EM_HEADERS, 5)
    d = (payload or {}).get("data") or {}
    if not d:
        raise ValueError("东方财富快照为空")
    ts_sec = _finite(d.get("f86"))
    ts_ms = int(ts_sec * 1000) if ts_sec and ts_sec > 1_000_000_000 else int(time.time() * 1000)
    return {
        "source": "东方财富实时快照",
        "name": d.get("f58") or row.get("name", ""),
        "last": _finite(d.get("f43")),
        "preClose": _finite(d.get("f60")),
        "changePct": _finite(d.get("f170")),
        "peDynamic": _finite(d.get("f162")),
        "pb": _finite(d.get("f167")),
        "turnoverRatePct": _finite(d.get("f168")),
        "volumeRatio": _finite(d.get("f50")),
        "totalMarketCap": _finite(d.get("f116")),
        "floatMarketCap": _finite(d.get("f117")),
        "limitUpPrice": _finite(d.get("f51")),
        "limitDownPrice": _finite(d.get("f52")),
        "ts": ts_ms,
    }


def _sina_code(symbol, market):
    sym = str(symbol or "").strip().upper()
    code = sym.split(".")[0]
    if market == "hk" or sym.endswith(".HK"):
        return "hk" + code.zfill(5)
    if sym.endswith(".BJ") or code.startswith(("92", "8", "4")):
        return "bj" + code
    if sym.endswith(".SS") or code.startswith(("6", "51", "56", "58")):
        return "sh" + code
    return "sz" + code


def fetch_sina_quote(row, fetcher=None):
    """Fast free Level-1 quote fallback via Sina Finance (hq.sinajs.cn) for A-shares."""
    if row.get("market") != "cn":
        raise ValueError("新浪行情仅用于 A 股降级")
    code = _sina_code(row["symbol"], "cn")
    url = f"https://hq.sinajs.cn/list={code}"
    if fetcher is not None:
        text = fetcher(url)
    else:
        req = urllib.request.Request(
            url,
            headers={"User-Agent": EM_HEADERS["User-Agent"], "Referer": "https://finance.sina.com.cn/"},
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            text = resp.read().decode("gbk", errors="ignore")
    m = re.search(r'"([^"]+)"', text or "")
    if not m:
        raise ValueError("新浪行情为空")
    parts = m.group(1).split(",")
    if len(parts) < 32:
        raise ValueError("新浪行情字段不完整")
    pre_close = _finite(parts[2])
    last = _finite(parts[3]) or pre_close
    if not last or last <= 0:
        raise ValueError("新浪行情价格无效")
    ts_ms = int(time.time() * 1000)
    try:
        dt = datetime.strptime(f"{parts[30].strip()} {parts[31].strip()}", "%Y-%m-%d %H:%M:%S").replace(tzinfo=BJ_TZ)
        ts_ms = int(dt.timestamp() * 1000)
    except ValueError:
        pass
    change_pct = ((last / pre_close) - 1.0) * 100.0 if pre_close and pre_close > 0 else None
    return {
        "source": "新浪财经实时快照",
        "name": parts[0].strip() or row.get("name", ""),
        "last": last,
        "preClose": pre_close,
        "changePct": round(change_pct, 2) if change_pct is not None else None,
        "ts": ts_ms,
    }


def fetch_cn_hk_quote(row, em_fetcher=None, sina_fetcher=None):
    """Fetch CN/HK quote via Eastmoney snapshot primary with automatic Sina A-share fallback."""
    try:
        snap = fetch_eastmoney_snapshot(row, fetcher=em_fetcher) if em_fetcher else fetch_eastmoney_snapshot(row)
        if snap.get("last") and snap["last"] > 0:
            return snap
    except Exception as em_exc:
        if row.get("market") != "cn":
            raise em_exc
    if row.get("market") == "cn":
        return fetch_sina_quote(row, fetcher=sina_fetcher)
    raise ValueError("东方财富未返回有效价格")


def market_session_status(market, now=None):
    """Return trading session state and adaptive polling interval in Beijing time."""
    if market == "crypto":
        return {
            "session": "open",
            "sessionLabel": "7×24 实时",
            "intervalSeconds": 2,
            "delayed": False,
        }
    dt = now.astimezone(BJ_TZ) if isinstance(now, datetime) else datetime.now(BJ_TZ)
    weekday = dt.weekday()  # 0=Mon .. 6=Sun
    hhmm = dt.hour * 100 + dt.minute
    if market == "cn":
        if weekday >= 5:
            return {"session": "closed", "sessionLabel": "A股休市（周末）", "intervalSeconds": 30, "delayed": False}
        if 915 <= hhmm < 930:
            return {"session": "auction", "sessionLabel": "A股集合竞价 · 实时", "intervalSeconds": 3, "delayed": False}
        if (930 <= hhmm <= 1130) or (1300 <= hhmm <= 1500):
            return {"session": "open", "sessionLabel": "A股盘中实时 · 3s", "intervalSeconds": 3, "delayed": False}
        if 1130 < hhmm < 1300:
            return {"session": "lunch", "sessionLabel": "A股午间休市", "intervalSeconds": 30, "delayed": False}
        return {"session": "closed", "sessionLabel": "A股已休市", "intervalSeconds": 30, "delayed": False}
    if market == "hk":
        if weekday >= 5:
            return {"session": "closed", "sessionLabel": "港股休市（周末）", "intervalSeconds": 30, "delayed": True}
        if (930 <= hhmm <= 1200) or (1300 <= hhmm <= 1600):
            return {"session": "open", "sessionLabel": "港股盘中 · 免费源延时15m", "intervalSeconds": 5, "delayed": True}
        if 1200 < hhmm < 1300:
            return {"session": "lunch", "sessionLabel": "港股午间休市", "intervalSeconds": 30, "delayed": True}
        return {"session": "closed", "sessionLabel": "港股已休市", "intervalSeconds": 30, "delayed": True}
    if market == "us":
        return {"session": "public", "sessionLabel": "美股公开源 · 可能延迟", "intervalSeconds": 10, "delayed": True}
    return {"session": "public", "sessionLabel": "公开源 · 可能延迟", "intervalSeconds": 10, "delayed": True}


def fetch_tushare_daily_metrics(symbol, token, fetcher=None):
    """Optional Tushare Pro daily_basic query for A-share PE/PB/turnover/dividend yield."""
    if not token or not str(symbol).endswith((".SS", ".SZ", ".BJ")):
        return None
    ts_code = str(symbol).replace(".SS", ".SH")
    body = json.dumps(
        {
            "api_name": "daily_basic",
            "token": token,
            "params": {"ts_code": ts_code, "limit": 5},
            "fields": "ts_code,trade_date,close,turnover_rate,volume_ratio,pe_ttm,pb,dv_ttm,total_mv,circ_mv",
        }
    ).encode("utf-8")
    if fetcher is not None:
        resp_data = fetcher(body)
    else:
        req = urllib.request.Request(
            "https://api.tushare.pro",
            data=body,
            headers={"Content-Type": "application/json", "User-Agent": "HarborCN/1.0"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=6) as resp:
            resp_data = json.loads(resp.read(2_000_000).decode("utf-8"))
    if not isinstance(resp_data, dict) or resp_data.get("code") != 0:
        return None
    data = resp_data.get("data") or {}
    fields = data.get("fields") or []
    items = data.get("items") or []
    if not fields or not items:
        return None
    row = dict(zip(fields, items[0]))
    return {
        "source": "Tushare Pro · daily_basic",
        "tradeDate": row.get("trade_date"),
        "close": _finite(row.get("close")),
        "peTTM": _finite(row.get("pe_ttm")),
        "pb": _finite(row.get("pb")),
        "turnoverRatePct": _finite(row.get("turnover_rate")),
        "volumeRatio": _finite(row.get("volume_ratio")),
        "dividendYieldTTM": _finite(row.get("dv_ttm")),
        "totalMarketCapWan": _finite(row.get("total_mv")),
    }


def analyze_limit_moves(candles, rules, pre_close=None):
    """Detect A-share limit-up / limit-down / blown-board / consecutive limit streaks."""
    limit_pct = rules.get("priceLimitPct")
    if not candles or limit_pct is None:
        return {"applicable": False, "state": "normal", "label": rules.get("priceLimitLabel", "")}

    latest = candles[-1]
    prev = _finite(pre_close) or (candles[-2]["close"] if len(candles) >= 2 else None)
    if not prev or prev <= 0:
        return {"applicable": True, "state": "normal", "label": rules["priceLimitLabel"]}

    up_px = round(prev * (1.0 + limit_pct), 2)
    down_px = round(prev * (1.0 - limit_pct), 2)
    tol = max(0.01, prev * 0.0015)

    state = "normal"
    if latest["close"] >= up_px - tol:
        state = "limit_up"
    elif latest["close"] <= down_px + tol:
        state = "limit_down"
    elif latest["high"] >= up_px - tol and latest["close"] < up_px - tol:
        state = "blown_limit_up"

    # Count recent limit-up / limit-down days over trailing 10 bars
    recent_up, recent_down, streak_up = 0, 0, 0
    window = candles[-11:]
    for i in range(1, len(window)):
        p0 = window[i - 1]["close"]
        if p0 <= 0:
            continue
        u = round(p0 * (1.0 + limit_pct), 2)
        d = round(p0 * (1.0 - limit_pct), 2)
        t = max(0.01, p0 * 0.0015)
        if window[i]["close"] >= u - t:
            recent_up += 1
        elif window[i]["close"] <= d + t:
            recent_down += 1
    for i in range(len(window) - 1, 0, -1):
        p0 = window[i - 1]["close"]
        u = round(p0 * (1.0 + limit_pct), 2)
        if window[i]["close"] >= u - max(0.01, p0 * 0.0015):
            streak_up += 1
        else:
            break

    labels = {
        "limit_up": f"触及涨停（涨停价 {up_px:.2f}）",
        "limit_down": f"触及跌停（跌停价 {down_px:.2f}）",
        "blown_limit_up": f"盘中触及涨停后回落/炸板（涨停价 {up_px:.2f}）",
        "normal": f"{rules['priceLimitLabel']}（参考涨停 {up_px:.2f} / 跌停 {down_px:.2f}）",
    }
    return {
        "applicable": True,
        "state": state,
        "limitUpPrice": up_px,
        "limitDownPrice": down_px,
        "recentLimitUps": recent_up,
        "recentLimitDowns": recent_down,
        "limitUpStreak": streak_up,
        "label": labels[state],
    }


def _strip_cn_hk_suffix_for_search(query):
    """Strip .SS/.SH/.SZ/.BJ/.HK suffix so Eastmoney/Sina suggest can match canonical ticker strings."""
    q = str(query or "").strip()
    m_cn = re.fullmatch(r"(\d{6})\.(?:SS|SH|SZ|BJ)", q, re.I)
    if m_cn:
        return m_cn.group(1)
    m_hk = re.fullmatch(r"0*(\d{1,5})\.HK", q, re.I)
    if m_hk:
        return m_hk.group(1).zfill(5)
    return q


def search_eastmoney_symbols(query, market="all", count=25, fetcher=_http_get_json):
    """Search full A-share, BSE, A-share ETF, HK, and Chinese-named US stocks via Eastmoney Suggest API."""
    api_q = _strip_cn_hk_suffix_for_search(query)
    if not api_q:
        return []
    params = urllib.parse.urlencode(
        {
            "input": api_q,
            "type": "14",
            "token": "D43BF722C8E33BDC906FB84D85E326E8",
            "count": str(max(1, min(int(count), 40))),
        }
    )
    url = f"https://searchapi.eastmoney.com/api/suggest/get?{params}"
    payload = fetcher(url, EM_HEADERS, 6)
    rows = ((payload or {}).get("QuotationCodeTable") or {}).get("Data") or []
    out = []
    for r in rows:
        code = str(r.get("Code") or "").strip().upper()
        name = str(r.get("Name") or "").strip()
        pinyin = str(r.get("PinYin") or "").strip()
        classify = str(r.get("Classify") or "")
        sec_type = str(r.get("SecurityTypeName") or "")
        mkt_num = str(r.get("MktNum") or "")
        jys = str(r.get("JYS") or "").upper()
        if not code or not name:
            continue
        if (classify == "AStock" or sec_type in ("沪A", "深A", "京A")) and re.fullmatch(r"\d{6}", code):
            if market not in ("all", "cn"):
                continue
            if sec_type == "京A" or code.startswith(("92", "8", "4")):
                sym, exch = code + ".BJ", "BSE"
            elif mkt_num == "1" or sec_type == "沪A" or code.startswith("6"):
                sym = code + ".SS"
                exch = "SSE-STAR" if code.startswith("688") else "SSE"
            else:
                sym = code + ".SZ"
                exch = "SZSE-ChiNext" if code.startswith(("300", "301")) else "SZSE"
            out.append((sym, "cn", name, exch, f"{code} {pinyin}".strip()))
        elif classify == "Fund" and mkt_num in ("0", "1") and re.fullmatch(r"(51|56|58|15|16)\d{4}", code):
            if market not in ("all", "cn"):
                continue
            sym = code + (".SS" if mkt_num == "1" else ".SZ")
            exch = "SSE-ETF" if mkt_num == "1" else "SZSE-ETF"
            out.append((sym, "cn", name, exch, f"{code} {pinyin} etf".strip()))
        elif classify == "HK" and mkt_num == "116" and re.fullmatch(r"\d{4,5}", code):
            if market not in ("all", "hk"):
                continue
            try:
                sym = normalize_hk_symbol(code)
            except ValueError:
                continue
            out.append((sym, "hk", name, "HKEX", f"{code} {pinyin}".strip()))
        elif classify == "UsStock" and re.fullmatch(r"[A-Z][A-Z0-9.\-]{0,14}", code):
            if market not in ("all", "us"):
                continue
            exch = jys if jys in ("NASDAQ", "NYSE", "AMEX", "ARCA") else "US"
            out.append((code, "us", name, exch, f"{code} {pinyin}".strip()))
    return out


def search_sina_symbols(query, market="all", fetcher=None):
    """Fallback A-share & HK symbol search via Sina Suggest API."""
    api_q = _strip_cn_hk_suffix_for_search(query)
    if not api_q:
        return []
    types = "11,12,13,14,15" if market == "cn" else "31" if market == "hk" else "11,12,13,14,15,31"
    url = f"https://suggest3.sinajs.cn/suggest/type={types}&key={urllib.parse.quote(api_q)}"
    if fetcher is not None:
        text = fetcher(url)
    else:
        req = urllib.request.Request(
            url,
            headers={"User-Agent": EM_HEADERS["User-Agent"], "Referer": "https://finance.sina.com.cn/"},
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            text = resp.read().decode("gbk", errors="ignore")
    m = re.search(r'"([^"]*)"', text or "")
    if not m or not m.group(1):
        return []
    out = []
    for entry in m.group(1).split(";"):
        parts = entry.split(",")
        if len(parts) < 6:
            continue
        name = (parts[4] or parts[0]).strip()
        stype = parts[1].strip()
        code = parts[2].strip().upper()
        full = parts[3].strip().lower()
        pinyin = parts[5].strip()
        if not name or not code:
            continue
        if stype in ("11", "12", "13", "14", "15") and re.fullmatch(r"\d{6}", code):
            if market not in ("all", "cn"):
                continue
            if full.startswith("bj") or code.startswith(("92", "8", "4")):
                sym, exch = code + ".BJ", "BSE"
            elif full.startswith("sh"):
                sym = code + ".SS"
                exch = "SSE-STAR" if code.startswith("688") else "SSE"
            else:
                sym = code + ".SZ"
                exch = "SZSE-ChiNext" if code.startswith(("300", "301")) else "SZSE"
            out.append((sym, "cn", name, exch, f"{code} {pinyin}".strip()))
        elif stype == "31" and re.fullmatch(r"\d{4,5}", code):
            if market not in ("all", "hk"):
                continue
            try:
                sym = normalize_hk_symbol(code)
            except ValueError:
                continue
            out.append((sym, "hk", name, "HKEX", f"{code} {pinyin}".strip()))
    return out


def search_cn_hk_symbols(query, market="all", count=25):
    """Search CN/HK symbols using Eastmoney Suggest primary with automatic Sina Suggest fallback."""
    last_err = None
    try:
        rows = search_eastmoney_symbols(query, market=market, count=count)
        if rows:
            return rows
    except Exception as exc:
        last_err = exc
    try:
        rows = search_sina_symbols(query, market=market)
        if rows:
            return rows
    except Exception as exc:
        if last_err is None:
            last_err = exc
    if last_err is not None:
        raise last_err
    return []


def fetch_cn_stock_news(symbol, name="", limit=10, fetcher=None):
    """Fetch Chinese stock headlines via Google News zh-CN RSS (graceful empty fallback)."""
    query = f"{name} {symbol.split('.')[0]} 股票 OR 财报 OR 公告".strip() if name else f"{symbol} 股票 财报"
    params = urllib.parse.urlencode({"q": query, "hl": "zh-CN", "gl": "CN", "ceid": "CN:zh-Hans"})
    url = "https://news.google.com/rss/search?" + params
    try:
        from briefing_data import fetch_feed

        rows = (fetcher or fetch_feed)(url, "中文财经检索")
        return rows[:limit]
    except Exception:
        return []


def build_cn_agent_context(descriptor, candles, tushare_token="", snapshot_fetcher=None):
    """Build rich CN/HK institutional rules + valuation + limit-move context for TradingAgents."""
    market = descriptor.get("market", "")
    if market not in ("cn", "hk"):
        return "", {}
    rules = classify_cn_hk_symbol(descriptor["symbol"], market, descriptor.get("name", ""))
    limit_info = analyze_limit_moves(candles, rules)
    snapshot = None
    tushare_info = None
    try:
        snapshot = (snapshot_fetcher or fetch_eastmoney_snapshot)(descriptor)
    except Exception:
        snapshot = None
    if market == "cn" and tushare_token:
        try:
            tushare_info = fetch_tushare_daily_metrics(descriptor["symbol"], tushare_token)
        except Exception:
            tushare_info = None

    lines = [
        f"【中国/港股市场规则（TradingAgents-CN 本土化约束）】",
        f"- 所属板块：{rules['board']} | 交收制度：{rules['settlement']} | 价格限制：{rules['priceLimitLabel']}",
        f"- 交易时段：{rules['tradingHours']} | 基准指数：{rules['benchmark']} | 计价币种：{rules['currency']}",
        f"- 规则风险提示：{rules['notes']}",
    ]
    if limit_info.get("applicable"):
        lines.append(
            f"- 涨跌停监测：{limit_info['label']}；近 10 根周期内涨停 {limit_info.get('recentLimitUps', 0)} 次、跌停 {limit_info.get('recentLimitDowns', 0)} 次"
            + (f"（当前连板 {limit_info['limitUpStreak']} 次）" if limit_info.get("limitUpStreak", 0) >= 2 else "")
        )
    if tushare_info:
        cap_yi = f"{tushare_info['totalMarketCapWan']/10000:.2f} 亿元" if tushare_info.get("totalMarketCapWan") else "DATA_UNAVAILABLE"
        lines.append(
            f"- Tushare Pro 估值指标（{tushare_info.get('tradeDate')}）：PE(TTM)={tushare_info.get('peTTM')}, PB={tushare_info.get('pb')}, "
            f"换手率={tushare_info.get('turnoverRatePct')}%, 量比={tushare_info.get('volumeRatio')}, 股息率={tushare_info.get('dividendYieldTTM')}%, 总市值={cap_yi}"
        )
    elif snapshot:
        cap_yi = f"{snapshot['totalMarketCap']/1e8:.2f} 亿" if snapshot.get("totalMarketCap") else "DATA_UNAVAILABLE"
        lines.append(
            f"- 东方财富实时微观指标：PE(动)={snapshot.get('peDynamic')}, PB={snapshot.get('pb')}, "
            f"换手率={snapshot.get('turnoverRatePct')}%, 量比={snapshot.get('volumeRatio')}, 总市值={cap_yi}"
        )
    else:
        lines.append("- 东方财富/Tushare 实时估值快照：DATA_UNAVAILABLE（请依赖财务工具并明确说明缺失字段，不得编造 PE/PB 或龙虎榜数据）。")

    if market == "cn":
        lines.append(
            "- A 股研究要点：除技术与财务基本面外，请结合政策导向、板块轮动、换手率/量比、大股东减持或解禁预期以及 T+1 隔夜流动性风险综合评估；未核实的资金流或龙虎榜数据须标明 DATA_UNAVAILABLE。"
        )
    else:
        lines.append(
            "- 港股研究要点：请关注南向港股通资金环境、港元/美元流动性与美联储利率敏感度、以及港股无涨跌停机制下的日内大幅波动风险。"
        )

    evidence = {
        "cn_rules": rules,
        "limit_status": limit_info,
        "cn_snapshot_source": tushare_info["source"] if tushare_info else (snapshot["source"] if snapshot else "unavailable"),
    }
    return "\n".join(lines), evidence
