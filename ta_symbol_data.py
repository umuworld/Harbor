"""Chart-timeframe research data adapter; original TradingAgents agents/graph are preserved."""
from datetime import datetime, timezone
from symbols import Symbols
from ta_okx_data import OKXData


class SymbolData(OKXData):
    def __init__(self, descriptor, region, asof, period="1H", tushare_token=""):
        import pandas as pd
        self.descriptor, self.inst, self.asof = descriptor, descriptor['symbol'], asof
        self.environment = 'public'
        self.period=period
        self.tushare_token = tushare_token
        self.tool_status = {}
        self.cn_context = ""
        self.cn_evidence = {}
        self.price_source = descriptor.get('source', '')
        if descriptor['kind']:
            from app import OKX, chart_candles
            client = OKX(region,'live')
            candles = chart_candles(client.call('/api/v5/market/candles',{'instId':self.inst,'bar':period,'limit':'300'}))
        else:
            res = Symbols().chart(descriptor, period)
            candles = res['candles']
            self.price_source = res.get('source', self.price_source)
        candles=[c for c in candles if c['confirmed']]
        if len(candles)<30:
            raise ValueError('所选周期已收盘K线不足30根，无法分析')
        self.frame=pd.DataFrame([dict(Date=pd.Timestamp(c['t'],unit='ms'),Open=c['open'],High=c['high'],
                                     Low=c['low'],Close=c['close'],Volume=c['volume']) for c in candles])
        self.tool_status['chart_prices']='available'
        if descriptor.get('market') in ('cn', 'hk'):
            from cn_market import build_cn_agent_context
            self.cn_context, self.cn_evidence = build_cn_agent_context(descriptor, candles, tushare_token=tushare_token)

    def load(self, symbol, as_of_date, **kwargs):
        import pandas as pd
        self.check(symbol)
        return self.frame[self.frame.Date < pd.Timestamp(as_of_date)+pd.Timedelta(days=1)].copy()

    def stock(self, symbol, start_date, end_date):
        import pandas as pd
        data=self.load(symbol,end_date)
        data=data[data.Date>=pd.Timestamp(start_date)]
        return f'Closed {self.period} bars, UTC timestamps. Indicator periods count these bars.\n'+data.to_csv(index=False)

    def indicators(self, symbol, indicator, as_of_date, look_back_days):
        result=super().indicators(symbol,indicator,as_of_date,look_back_days)
        return result.replace('OKX daily indicator',self.period+' bar indicator').replace('closed daily candles','closed '+self.period+' candles')

    def verified_snapshot(self, symbol, as_of_date, look_back_days=30, indicators=None):
        """Intraday-safe verified OHLCV snapshot aligned with data.stock() cutoff (no false previous-day drop)."""
        import pandas as pd
        from datetime import timedelta
        from stockstats import wrap
        from tradingagents.dataflows.vendors.yahoo.snapshot import DEFAULT_SNAPSHOT_INDICATORS

        df = self.load(symbol, as_of_date)
        if df is None or df.empty:
            return "行情验证快照：暂无可用已收盘 K 线数据。"
        df = df.sort_values("Date").reset_index(drop=True)
        stock_df = wrap(df.copy())
        selected = tuple(indicators or DEFAULT_SNAPSHOT_INDICATORS)
        indicator_values = {}
        for name in selected:
            try:
                val = stock_df[name].iloc[-1]
                indicator_values[name] = "暂无" if pd.isna(val) else f"{float(val):.4f}".rstrip("0").rstrip(".")
            except Exception:
                indicator_values[name] = "暂无"

        def _fmt_bj(ts):
            if pd.isna(ts):
                return "—"
            bj = pd.Timestamp(ts) + timedelta(hours=8)
            return bj.strftime("%Y-%m-%d %H:%M") if self.period in ("1m", "5m", "15m", "1H", "4H") else bj.strftime("%Y-%m-%d")

        def _fmt_num(v):
            if v is None or pd.isna(v):
                return "暂无"
            return f"{float(v):.4f}".rstrip("0").rstrip(".")

        latest = df.iloc[-1]
        window = max(1, min(int(look_back_days or 30), 30))
        recent = df.tail(window)
        period_label = {"1m": "1分钟线", "5m": "5分钟线", "15m": "15分钟线", "1H": "1小时线", "4H": "4小时线", "1Dutc": "日线", "3Dutc": "3日线", "1Wutc": "周线", "1Mutc": "月线"}.get(self.period, self.period)
        lines = [
            f"## {self.inst} 已核实行情快照（{period_label}）",
            "",
            f"- 分析日期：{as_of_date}",
            f"- 最新已收盘 K 线时间：{_fmt_bj(latest['Date'])}（北京时间）",
            f"- 数据来源：{self.price_source or self.descriptor.get('source', '公开行情')}（与 K 线行情工具口径完全一致）",
            "",
            "### 最新已收盘 OHLCV",
            "",
            "| 字段 | 数值 |",
            "|---|---:|",
            f"| 开盘 | {_fmt_num(latest.get('Open'))} |",
            f"| 最高 | {_fmt_num(latest.get('High'))} |",
            f"| 最低 | {_fmt_num(latest.get('Low'))} |",
            f"| 收盘 | {_fmt_num(latest.get('Close'))} |",
            f"| 成交量 | {_fmt_num(latest.get('Volume'))} |",
            "",
            "### 最新已核实技术指标",
            "",
            "| 指标 | 数值 |",
            "|---|---:|",
        ]
        for name, val in indicator_values.items():
            lines.append(f"| {name} | {val} |")
        lines += ["", f"### 最近 {len(recent)} 根收盘价（北京时间）", "", "| 时间 | 收盘价 |", "|---|---:|"]
        for _, row in recent.iterrows():
            lines.append(f"| {_fmt_bj(row['Date'])} | {_fmt_num(row.get('Close'))} |")
        lines += [
            "",
            "请以本快照作为精确价格与技术指标的核对基准。撰写中文报告时直接写中文来源名称（如“1小时线行情”“腾讯实时快照”），不要在正文中输出英文工具函数名。",
        ]
        return "\n".join(lines)

    def context(self):
        d=self.descriptor
        base = (f"Exact instrument: {self.inst}, {d['name']}, {d['exchange']}, market={d['market']}, currency={d['currency']}. "
                f"Requested research timeframe is {self.period}. ALL price/indicator tools return CLOSED {self.period} bars from {self.price_source or d['source']}; "
                "50/200 period tool identifiers count bars of the requested timeframe, not necessarily days. Do not call them 50/200-day averages. "
                f"Latest closed bar UTC: {self.frame.iloc[-1].Date}. Sources can be delayed; distinguish latest bar from now. "
                "Analyze only this instrument. Never substitute a similar stock, token or futures price. "
                "For crypto/commodities company financial statements are NOT APPLICABLE. For equities use actual financial tools. "
                "The report is research only, never an executable order. Explicitly state missing evidence, uncertainty and invalidation conditions. "
                "If evidence is insufficient conclude REVIEW; never invent prices, financials, probabilities or sources.")
        return base + ("\n\n" + self.cn_context if self.cn_context else "")

    def evidence(self):
        ev = dict(source=self.price_source or self.descriptor['source'],inst=self.inst,bar=self.period,rows=len(self.frame),
                  latest_bar=str(self.frame.iloc[-1].Date),tool_status=dict(self.tool_status),
                  corporate_fundamentals='applicable' if self.descriptor['market'] in ('us','cn','hk') else 'not_applicable')
        if self.cn_evidence:
            ev.update(self.cn_evidence)
        return ev


def install_symbol_data(descriptor, region, asof, cfg, period="1H", tushare_token=""):
    from tradingagents.agents import tools as ta_tools
    from tradingagents.dataflows import router
    from tradingagents.dataflows.vendors.yahoo import snapshot
    data=SymbolData(descriptor,region,asof,period,tushare_token=tushare_token)
    for name,fn in [('get_stock_data',data.stock),('get_indicators',data.indicators)]:
        router.VENDOR_METHODS[name]['harbor_symbol']=fn
        cfg['tool_vendors'][name]='harbor_symbol'
    snapshot.load_ohlcv=data.load
    ta_tools.build_verified_market_snapshot=data.verified_snapshot
    # Financial and news tools still use upstream implementations; record retrieval outcomes.
    for name in ('get_news','get_fundamentals','get_balance_sheet','get_cashflow','get_income_statement'):
        original=router.VENDOR_METHODS[name]['yfinance']
        def wrapped(*args,_name=name,_fn=original,**kwargs):
            try:
                if descriptor['kind'] and _name=='get_news':
                    ticker=descriptor['symbol'].split('-')[0]+'-USD'
                    args=(ticker,)+args[1:] if args else args
                    if 'ticker' in kwargs: kwargs['ticker']=ticker
                result=_fn(*args,**kwargs)
                text=str(result)
                # For CN/HK stocks, augment Yahoo news with official CN announcements and Chinese news headlines.
                if _name == 'get_news' and descriptor.get('market') in ('cn', 'hk'):
                    extra_blocks = []
                    if descriptor.get('market') == 'cn':
                        try:
                            from cn_market import fetch_cn_announcements
                            anns = fetch_cn_announcements(descriptor['symbol'], limit=8)
                            if anns:
                                ann_lines = "\n".join(
                                    f"- [{a['title']}]({a['url']}) ({a['source']}, {a['date']})" if a.get('url') else f"- {a['title']} ({a['source']}, {a['date']})"
                                    for a in anns
                                )
                                extra_blocks.append("## 上市公司官方公告（东方财富公告）\n" + ann_lines)
                        except Exception:
                            pass
                    try:
                        from cn_market import fetch_cn_stock_news
                        cn_rows = fetch_cn_stock_news(descriptor['symbol'], descriptor.get('name', ''), limit=8)
                        if cn_rows:
                            extra = "\n".join(
                                f"- [{r['title']}]({r['url']}) ({r['publisher']}, {r['published_at']})" for r in cn_rows
                            )
                            extra_blocks.append("## 中文财经补充新闻样本（标题级）\n" + extra)
                    except Exception:
                        pass
                    if extra_blocks:
                        joined = "\n\n".join(extra_blocks)
                        text = (joined + "\n\n" + text) if text else joined
                        result = text
                # For A-shares, augment get_fundamentals with official Eastmoney F10 main financial indicators.
                if _name == 'get_fundamentals' and descriptor.get('market') == 'cn':
                    try:
                        from cn_market import fetch_cn_f10_financials, format_cn_f10_summary
                        f10_rows = fetch_cn_f10_financials(descriptor['symbol'], periods=4)
                        f10_md = format_cn_f10_summary(f10_rows)
                        if f10_md:
                            text = (f10_md + "\n\n" + text) if text else f10_md
                            result = text
                    except Exception:
                        pass
                data.tool_status[_name]='unavailable' if not text or 'DATA_UNAVAILABLE' in text or 'No data' in text else 'returned_unverified'
                return result
            except Exception:
                data.tool_status[_name]='unavailable'
                return 'DATA_UNAVAILABLE: source request failed. Do not invent missing information.'
        router.VENDOR_METHODS[name]['harbor_symbol']=wrapped
        cfg['tool_vendors'][name]='harbor_symbol'
    return data
