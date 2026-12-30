"""Price-tool adapter only. Upstream agents and decision graph remain untouched."""
from datetime import datetime, timezone


class OKXData:
    def __init__(self, inst, region, environment, asof):
        import pandas as pd
        from app import OKX
        self.inst, self.asof, self.environment = inst, asof, environment
        self.client = OKX(region, environment)
        kind = "SWAP" if inst.endswith("-SWAP") else "SPOT"
        rows = self.client.call("/api/v5/public/instruments", {"instType":kind, "instId":inst})
        if not rows or rows[0].get("state") != "live":
            raise ValueError("OKX 产品不可用")
        self.instrument = rows[0]
        self.quote = self.client.ticker(inst)
        # UTC daily bars retain the upstream meaning of 50/200 DAY indicators.
        raw, after = [], None
        for _ in range(3):
            params = {"instId":inst, "bar":"1Dutc", "limit":"100"}
            if after:
                params["after"] = after
            batch = self.client.call("/api/v5/market/history-candles", params)
            if not batch:
                break
            raw.extend(batch);after = min(r[0] for r in batch)
        by_time = {int(r[0]): r for r in raw if len(r) > 8 and r[8] == "1"}
        self.frame = pd.DataFrame([{"Date":pd.Timestamp(t, unit="ms", tz="UTC").tz_localize(None),
                   "Open":float(r[1]),"High":float(r[2]),"Low":float(r[3]),"Close":float(r[4]),"Volume":float(r[5])}
                   for t,r in sorted(by_time.items())])
        if self.frame.empty or len(self.frame) < 30:
            raise ValueError("日线不足 30 根")
        self.frame = self.frame[self.frame.Date <= pd.Timestamp(asof)]
        if (pd.Timestamp(asof) - self.frame.iloc[-1].Date).days > 2:
            raise ValueError("日线数据过期")

    def check(self, symbol):
        if symbol.upper() != self.inst:
            raise ValueError("工具不能替换正在分析的产品")

    def load(self, symbol, as_of_date, **kwargs):
        import pandas as pd
        self.check(symbol)
        return self.frame[self.frame.Date <= pd.Timestamp(as_of_date)].copy()

    def stock(self, symbol, start_date, end_date):
        import pandas as pd
        df = self.load(symbol, end_date)
        df = df[df.Date >= pd.Timestamp(start_date)]
        return "OKX %s UTC DAILY closed bars; quote=USDT. Environment=%s.\n%s" % (self.inst,self.environment,df.to_csv(index=False))

    def indicators(self, symbol, indicator, as_of_date, look_back_days):
        from stockstats import wrap
        allowed = {"close_50_sma","close_200_sma","close_10_ema","macd","macds","macdh","rsi","boll","boll_ub","boll_lb","atr","vwma"}
        if indicator not in allowed:
            return "Unavailable: unsupported indicator."
        frame = self.load(symbol, as_of_date)
        if indicator == "close_200_sma" and len(frame) < 200:
            return "Unavailable: fewer than 200 closed daily candles."
        data = wrap(frame.copy())
        data[indicator]
        return "OKX daily indicator, not an investment decision:\n" + data[["Date",indicator]].tail(min(max(int(look_back_days),1),30)).to_csv(index=False)

    def context(self):
        base = self.inst.split("-")[0]
        gold = " XAUT is tokenized gold, not a gold futures contract or a mining company." if base == "XAUT" else ""
        product = "USDT linear perpetual derivative, with funding/liquidation risks; NOT the spot token" if self.inst.endswith("-SWAP") else "spot asset quoted in USDT"
        return (f"Analyze the exact OKX instrument `{self.inst}`: {product}.{gold} "
                f"Price tools use OKX UTC DAILY closed candles; latest live quotation {self.quote['last']} USDT "
                f"at epoch milliseconds {self.quote['ts']}. Trading environment: {self.environment}. "
                "This is a crypto/commodity instrument, not a listed company. Corporate financial statements are not applicable. "
                "News/social sources may describe the underlying asset, not this exchange contract. "
                "Do not substitute prices for a similarly named stock, futures contract or token. "
                "This is a day-scale research workflow, not an intraday/high-frequency strategy.")

    def news(self, ticker, start_date, end_date):
        from tradingagents.dataflows.vendors.yahoo.news import get_news_yfinance
        self.check(ticker)
        base = self.inst.split("-")[0]
        symbol = "GC=F" if base == "XAU" else base + "-USD"
        return f"Underlying news lookup: {symbol}. Headlines are context, never a replacement for {self.inst} prices.\n" + get_news_yfinance(symbol, start_date, end_date)

    def evidence(self):
        return {"source":"OKX", "inst":self.inst, "environment":self.environment,
                "bar":"1Dutc", "rows":len(self.frame), "latest_bar":str(self.frame.iloc[-1].Date),
                "quote":self.quote["last"], "quote_ts":self.quote["ts"], "corporate_fundamentals":"not_applicable"}


def install_okx_data(inst, region, environment, asof):
    from tradingagents.dataflows import router
    from tradingagents.dataflows.vendors.yahoo import snapshot
    from tradingagents.agents.analysts import sentiment_analyst
    data = OKXData(inst, region, environment, asof)
    router.VENDOR_METHODS["get_stock_data"]["harbor_okx"] = data.stock
    router.VENDOR_METHODS["get_indicators"]["harbor_okx"] = data.indicators
    router.VENDOR_METHODS["get_news"]["harbor_okx"] = data.news
    snapshot.load_ohlcv = data.load
    # Feed the original sentiment node the underlying's conventional crypto ticker.
    original_stocktwits = sentiment_analyst.fetch_stocktwits_messages
    original_reddit = sentiment_analyst.fetch_reddit_posts
    underlying = inst.split("-")[0] + "-USD"
    sentiment_analyst.fetch_stocktwits_messages = lambda ticker, **kw: original_stocktwits(underlying, **kw)
    sentiment_analyst.fetch_reddit_posts = lambda ticker, subs, **kw: original_reddit(underlying, sentiment_analyst.CRYPTO_SUBREDDITS, **kw)
    return data
