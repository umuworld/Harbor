"""One normalized OHLCV boundary; no broker writes and no synthetic price fallback."""
import re
import time

PERIODS={'1m':'1m','5m':'5m','15m':'15m','1h':'1H','4h':'4H','1d':'1Dutc','3d':'3Dutc','1w':'1Wutc','1mo':'1Mutc'}
VERSION='2026.12.23-realtime-free-v5'


def normalize_symbol(symbol, market):
    if market not in ('crypto','us','cn','hk','commodity') or not isinstance(symbol,str) or not symbol.strip() or len(symbol)>40:
        raise ValueError('无效的标的或市场')
    symbol=symbol.strip().upper().replace('/','-')
    if market=='cn':
        from cn_market import normalize_cn_symbol
        if re.fullmatch(r'\d{6}',symbol):
            symbol=normalize_cn_symbol(symbol)
    if market=='hk':
        from cn_market import normalize_hk_symbol
        symbol=normalize_hk_symbol(symbol)
    if market=='commodity':symbol={'CL':'CL=F','GC':'GC=F','SI':'SI=F','XAUUSD':'XAU-USD','XAGUSD':'XAG-USD'}.get(symbol,symbol)
    if market=='crypto' and re.fullmatch(r'[A-Z0-9]{1,20}',symbol):symbol+='-USDT'
    return symbol


class MarketData:
    def __init__(self, engine):self.engine=engine

    def kline(self,symbol,market,timeframe='1h',before=None):
        from app import chart_timestamp, CHART_PERIODS
        symbol=normalize_symbol(symbol,market)
        period=PERIODS.get(timeframe,timeframe)
        if period not in CHART_PERIODS:raise ValueError('请选择一分钟、五分钟、十五分钟、一小时、四小时、一日、三日、一周或一月')
        cursor=chart_timestamp(before) if before is not None else None
        if market in ('crypto','commodity') and re.fullmatch(r'[A-Z0-9]{1,20}-USDT(?:-SWAP)?',symbol):
            expected='commodity' if symbol.split('-')[0] in ('XAU','XAUT') else 'crypto'
            if market!=expected:raise ValueError('标的与所选市场不一致')
            result=self.engine.market_history(symbol,period,cursor) if cursor else self.engine.market(symbol,period)
            result.update(source='OKX · 公开行情',currency='USDT',changeBasis='24h',refreshSeconds=5,quoteRefreshSeconds=2,session='open',sessionLabel='7×24 实时')
        else:
            if symbol in ('XAU-USD','XAG-USD'):
                raise ValueError('现货黄金/白银尚未配置可用行情源。Yahoo 不提供此代码的有效K线；请单独选择 XAUT-USDT（黄金代币）、GC=F / SI=F（期货），它们并非同一产品。')
            row=self.engine.symbols.resolve(symbol,market,self.engine.region)
            if row['kind']:raise ValueError('标的市场不一致')
            chart_fn=getattr(type(self.engine.symbols),'chart',None)
            if callable(chart_fn):
                result=self.engine.symbols.chart(row,period,cursor)
            else:
                result=self.engine.symbols.yahoo_chart(row,period,cursor)
            from cn_market import market_session_status
            sess=market_session_status(market)
            result.update(changeBasis='previousClose',refreshSeconds=15,quoteRefreshSeconds=sess['intervalSeconds'],delayed=True,session=sess['session'],sessionLabel=sess['sessionLabel'])
        return dict(result,market=market,symbol=symbol,fetchedAt=int(time.time()*1000))

    def quote(self,symbol,market):
        from app import OKX, chart_period
        symbol=normalize_symbol(symbol,market)
        if market in ('crypto','commodity') and re.fullmatch(r'[A-Z0-9]{1,20}-USDT(?:-SWAP)?',symbol):
            expected='commodity' if symbol.split('-')[0] in ('XAU','XAUT') else 'crypto'
            if market!=expected:raise ValueError('标的与所选市场不一致')
            chart_period(symbol,'1H')
            client=self.engine.client if self.engine.connected else OKX(self.engine.region,'live')
            ticker=client.ticker(symbol)
            return dict(instId=symbol,environment=client.environment,ticker=ticker,changeBasis='24h',source='OKX',
                        session='open',sessionLabel='7×24 实时',intervalSeconds=2,delayed=False,fetchedAt=int(time.time()*1000))
        if market=='crypto' or symbol in ('XAU-USD','XAG-USD'):
            raise ValueError('此标的暂不支持快速报价')
        if market=='commodity' and re.fullmatch(r'[A-Z0-9]{1,20}-USDT(?:-SWAP)?',symbol):
            raise ValueError('标的与所选市场不一致')
        row=self.engine.symbols.resolve(symbol,market,self.engine.region)
        if row.get('kind'):
            raise ValueError('标的市场不一致')
        result=self.engine.symbols.fast_quote(row,self.engine.region)
        return dict(result,market=market,symbol=symbol,fetchedAt=int(time.time()*1000))
