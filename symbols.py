"""Public symbol discovery and read-only chart adapters. No broker execution API."""
import math
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta

MARKETS = {'all', 'crypto', 'us', 'cn', 'hk', 'commodity'}
PERIODS = {'1m': ('1m', '7d', 60), '5m': ('5m', '60d', 300), '15m': ('15m', '60d', 900),
           '1H': ('1h', '730d', 3600), '4H': ('1h', '730d', 14400),
           '1Dutc': ('1d', 'max', 86400), '3Dutc': ('1d', 'max', 259200),
           '1Wutc': ('1wk', 'max', 604800), '1Mutc': ('1mo', 'max', 2678400)}
SEEDS = [
    ('NVDA','us','英伟达 NVIDIA','NASDAQ','yingweida ywd'),
    ('AAPL','us','苹果 Apple','NASDAQ','pingguo pg'),
    ('MSFT','us','微软 Microsoft','NASDAQ','weiruan wr'),
    ('TSLA','us','特斯拉 Tesla','NASDAQ','tesila tsl'),
    ('AMZN','us','亚马逊 Amazon','NASDAQ','yamaxun ymx'),
    ('GOOGL','us','谷歌 Alphabet','NASDAQ','guge gg'),
    ('META','us','Meta Platforms','NASDAQ','脸书 lianshu ls'),
    ('AMD','us','超威半导体 AMD','NASDAQ','chaowei cwd'),
    ('BABA','us','阿里巴巴 Alibaba ADR','NYSE','alibaba albb'),
    ('BRK-B','us','伯克希尔 Berkshire Hathaway B','NYSE','bokexier bkxe'),
    ('SPY','us','标普500 ETF','NYSE ARCA','biaopu bp'),
    ('QQQ','us','纳斯达克100 ETF','NASDAQ','nasidake nsdk'),
    ('600519.SS','cn','贵州茅台','SSE','guizhoumaotai gzmt maotai mt'),
    ('000001.SZ','cn','平安银行','SZSE','pinganyinhang payh'),
    ('300750.SZ','cn','宁德时代','SZSE','ningdeshidai ndsd'),
    ('002594.SZ','cn','比亚迪','SZSE','biyadi byd'),
    ('600036.SS','cn','招商银行','SSE','zhaoshangyinhang zsyh'),
    ('601318.SS','cn','中国平安','SSE','zhongguopingan zgpa'),
    ('000858.SZ','cn','五粮液','SZSE','wuliangye wly'),
    ('GC=F','commodity','黄金期货 Gold Futures','COMEX','黄金 gold huangjin hj'),
    ('SI=F','commodity','白银期货 Silver Futures','COMEX','白银 silver baiyin by'),
    ('CL=F','commodity','WTI 原油期货','NYMEX','原油 crude oil yuanyou yy'),
    ('BZ=F','commodity','布伦特原油期货','ICE','brent bulunte blt'),
]
SEEDS += [
    ('XAU-USD','commodity','现货黄金（暂无可用行情源）','OTC','xau xauusd huangjin hj'),
    ('XAG-USD','commodity','现货白银（暂无可用行情源）','OTC','xag xagusd baiyin by'),
    ('BTC-USDT','crypto','比特币 Bitcoin','OKX','bitebi btb','SPOT'),
    ('ETH-USDT','crypto','以太坊 Ethereum','OKX','yitaifang ytf','SPOT'),
    ('SOL-USDT','crypto','索拉纳 Solana','OKX','suolana sln','SPOT'),
    ('DOGE-USDT','crypto','狗狗币 Dogecoin','OKX','gougoubi ggb','SPOT'),
    ('XAUT-USDT','commodity','Tether Gold 黄金代币','OKX','huangjin hj','SPOT'),
]
from cn_market import CN_HK_EXTRA_SEEDS
SEEDS += CN_HK_EXTRA_SEEDS

ALIASES = {'BTC':'比特币 Bitcoin bitebi btb', 'ETH':'以太坊 Ethereum yitaifang ytf',
           'XAUT':'黄金 Tether Gold huangjin hj', 'XAU':'黄金 Gold huangjin hj', 'SOL':'索拉纳 Solana suolana sln'}


def norm(value):
    return re.sub(r'[\s/_.=\-]', '', str(value)).casefold()


def item(symbol, market, name, exchange, aliases='', kind=''):
    # Explicit aliases plus generated Chinese full pinyin/initials for provider names.
    try:
        from pypinyin import lazy_pinyin, Style
        aliases += ' ' + ''.join(lazy_pinyin(name)) + ' ' + ''.join(lazy_pinyin(name, style=Style.FIRST_LETTER))
    except ImportError:
        pass  # Curated aliases remain available before a dependency upgrade.
    return dict(id=f'{market}:{symbol}', symbol=symbol, market=market, name=name,
                exchange=exchange, aliases=aliases, kind=kind, source='OKX' if kind else '未配置现货金属行情源' if exchange=='OTC' else '东方财富 / Yahoo' if market in ('cn','hk') else 'Yahoo Finance',
                currency='USDT' if kind else 'CNY' if market == 'cn' else 'HKD' if market == 'hk' else 'USD',
                price=None, change=None, quoteTime=None, tradable=False)


def matches(row, query):
    return all(norm(word) in norm(' '.join(str(row.get(k,'')) for k in ('symbol','name','aliases','exchange')))
               for word in str(query).split())


def finite(value):
    try:
        n = float(value)
        return n if math.isfinite(n) else None
    except (ValueError, TypeError):
        return None


class Symbols:
    def __init__(self):
        self.rows = {r['id']:r for r in (item(*s) for s in SEEDS)}
        self.cache = {}
        self.lock = threading.RLock()
        self.pool = ThreadPoolExecutor(max_workers=6, thread_name_prefix='symbol-data')

    def cached(self, key, ttl, fetch):
        with self.lock:
            entry = self.cache.get(key)
            if entry and time.monotonic()-entry[0] < ttl:
                future = entry[1]
            else:
                future = self.pool.submit(fetch)
                self.cache[key] = (time.monotonic(), future)
                if len(self.cache) > 300:
                    self.cache.pop(next(iter(self.cache)))
        try:
            return future.result(timeout=35)
        except Exception:
            with self.lock:
                if self.cache.get(key, (None,None))[1] is future:
                    self.cache.pop(key, None)
            raise

    def catalogue(self, region):
        def fetch():
            from app import OKX
            client = OKX(region, 'live')
            rows, errors = [], []
            for kind in ('SPOT','SWAP'):
                try:
                    products = client.call('/api/v5/public/instruments', {'instType':kind})
                    for p in products:
                        symbol = p.get('instId','')
                        if p.get('state') != 'live' or not re.fullmatch(r'[A-Z0-9]{1,20}-USDT(?:-SWAP)?', symbol):
                            continue
                        base = symbol.split('-')[0]
                        rows.append(item(symbol, 'commodity' if base in ('XAUT','XAU') else 'crypto',
                                         ALIASES.get(base,base).split(' ')[0] + (' 永续合约' if kind=='SWAP' else ' 现货'),
                                         'OKX', ALIASES.get(base,''), kind))
                except Exception:
                    errors.append('OKX '+kind+' 品种暂不可用')
            return rows, errors
        rows, errors = self.cached(('catalogue',region), 300, fetch)
        with self.lock:
            self.rows.update({r['id']:r for r in rows})
        return rows, errors

    def remote_search(self, query, market='all'):
        rows, errs = [], []
        has_cjk = bool(re.search(r'[\u4e00-\u9fff]', str(query)))
        if market in ('all', 'cn', 'hk') or has_cjk:
            try:
                from cn_market import search_cn_hk_symbols
                for row_tuple in search_cn_hk_symbols(query, market=market):
                    rows.append(item(*row_tuple))
            except Exception as exc:
                errs.append(exc)
        need_yahoo = (
            (market == 'us' and (not has_cjk or not rows))
            or (market == 'all' and not has_cjk)
            or (market in ('cn', 'hk') and not rows and not has_cjk)
        )
        if need_yahoo:
            try:
                import yfinance as yf
                results = yf.Search(query, max_results=30, news_count=0, lists_count=0, timeout=8).quotes
                for q in results:
                    symbol, exchange = q.get('symbol', ''), q.get('exchange', '')
                    if re.fullmatch(r'\d{6}\.(SS|SZ|BJ)', symbol) and q.get('quoteType') == 'EQUITY':
                        m, exchange = 'cn', 'SSE' if symbol.endswith('.SS') else 'SZSE' if symbol.endswith('.SZ') else 'BSE'
                    elif re.fullmatch(r'\d{4,5}\.HK', symbol) and q.get('quoteType') in ('EQUITY', 'ETF'):
                        m, exchange = 'hk', 'HKEX'
                    elif exchange in ('NMS', 'NGM', 'NCM', 'NYQ', 'ASE', 'PCX', 'BTS') and q.get('quoteType') in ('EQUITY', 'ETF') and re.fullmatch(r'[A-Z][A-Z0-9.\-]{0,14}', symbol):
                        m, exchange = 'us', {'NMS': 'NASDAQ', 'NGM': 'NASDAQ', 'NCM': 'NASDAQ', 'NYQ': 'NYSE', 'PCX': 'NYSE ARCA'}.get(exchange, exchange)
                    else:
                        continue
                    rows.append(item(symbol, m, q.get('longname') or q.get('shortname') or symbol, exchange))
            except Exception as exc:
                errs.append(exc)
        if not rows and errs:
            raise errs[0]
        return rows

    def search(self, query='', market='all', kind='', region='global'):
        if market not in MARKETS or kind not in ('', 'SPOT', 'SWAP') or len(query) > 80:
            raise ValueError('搜索条件无效')
        errors, remote = [], []
        crypto = []
        if market in ('all', 'crypto', 'commodity'):
            crypto, errors = self.catalogue(region)
        with self.lock:
            local = [dict(r) for r in self.rows.values()]
        local_found = [
            r for r in crypto + local
            if matches(r, query)
            and (market == 'all' or r['market'] == market)
            and (not kind or r['kind'] == kind)
        ]
        q_clean = query.strip()
        has_cjk = bool(re.search(r'[\u4e00-\u9fff]', q_clean))
        is_code = bool(re.fullmatch(r'\d{4,6}(?:\.(?:SS|SH|SZ|BJ|HK))?', q_clean, re.I))
        need_remote = (
            bool(q_clean)
            and market in ('all', 'us', 'cn', 'hk')
            and not kind
            and (
                not any(not r['kind'] for r in local_found)
                or (market in ('all', 'cn', 'hk') and (has_cjk or is_code))
            )
        )
        if need_remote:
            try:
                remote = self.cached(('search', market, q_clean), 300, lambda: self.remote_search(q_clean, market))
                with self.lock:
                    for r in remote:
                        self.rows.setdefault(r['id'], r)
            except Exception:
                if not local_found:
                    errors.append('在线股票搜索暂不可用，显示本地匹配结果')
        found = list({r['id']: r for r in remote + local_found if (market == 'all' or r['market'] == market)
                      and (not kind or r['kind'] == kind)}.values())
        priority = {'BTC-USDT': 0, 'ETH-USDT': 1, 'XAUT-USDT': 2, 'NVDA': 3, '600519.SS': 4, '0700.HK': 5}
        nq = norm(q_clean)
        def rank(r):
            ns = norm(r['symbol'])
            ncode = norm(r['symbol'].split('.')[0])
            nname = norm(r['name'])
            exact = 0 if (nq and (ns == nq or ncode == nq or nname == nq)) else (1 if (nq and (ncode.startswith(nq) or nname.startswith(nq))) else 2)
            return (exact, priority.get(r['symbol'], 20), r['symbol'])
        found.sort(key=rank)
        return dict(items=found[:80], total=len(found), warnings=errors,
                    note='公开行情；股票/期货可能延迟，价格与涨跌按来源时间。OKX 为24小时涨跌，股票为上一交易日收盘基准。')

    def resolve(self, symbol, market, region='global'):
        if market not in MARKETS-{'all'} or not isinstance(symbol,str) or len(symbol)>40:
            raise ValueError('标的或市场无效')
        from market_data import normalize_symbol
        symbol=normalize_symbol(symbol,market)
        key = market+':'+symbol
        with self.lock:
            row = self.rows.get(key)
        if not row:
            result = self.search(symbol, market, region=region)
            row = next((r for r in result['items'] if r['id']==key),None)
        if not row:
            raise ValueError('未找到此市场的标的，请从搜索结果选择')
        return dict(row)

    def quotes(self, ids, region='global'):
        if not isinstance(ids,list) or len(ids)>12:
            raise ValueError('一次最多查询12个报价')
        rows = []
        for key in ids:
            if not isinstance(key,str) or ':' not in key:
                raise ValueError('无效标的')
            market,symbol=key.split(':',1)
            rows.append(self.resolve(symbol,market,region))
        def one(row):
            try:
                if row['kind']:
                    from app import OKX
                    q = self.cached(('quote',region,row['symbol']),15,lambda:OKX(region,'live').ticker(row['symbol']))
                    price, prior, stamp = finite(q.get('last')),finite(q.get('open24h')),finite(q.get('ts'))
                    change = (price/prior-1)*100 if price is not None and prior else None
                    status = '24h'
                elif row['market'] in ('cn', 'hk'):
                    try:
                        from cn_market import fetch_eastmoney_snapshot
                        snap = self.cached(('em_snap', row['symbol']), 15, lambda: fetch_eastmoney_snapshot(row))
                        price, prior = snap.get('last'), snap.get('preClose')
                        change = snap.get('changePct') if snap.get('changePct') is not None else ((price/prior-1)*100 if price is not None and prior else None)
                        stamp = int(time.time() * 1000) if price is not None else None
                        status = '东方财富 · 较昨收'
                    except Exception:
                        q = self.chart(row,'1H')
                        price,prior,stamp = q['ticker']['last'],q['ticker']['open24h'],q['ticker']['ts']
                        row['currency'] = q.get('currency',row['currency'])
                        change = (price/prior-1)*100 if price is not None and prior else None
                        status = '可能延迟 · 较昨收'
                else:
                    q = self.chart(row,'1H')
                    price,prior,stamp = q['ticker']['last'],q['ticker']['open24h'],q['ticker']['ts']
                    row['currency'] = q.get('currency',row['currency'])
                    change = (price/prior-1)*100 if price is not None and prior else None
                    status = '可能延迟 · 较昨收'
                row.update(price=price,change=change,quoteTime=stamp,quoteStatus=status)
            except Exception:
                row.update(quoteStatus='报价暂不可用')
            return row
        # Submit outside the cache executor to avoid nested-future starvation.
        with ThreadPoolExecutor(max_workers=4) as pool:
            return list(pool.map(one,rows))

    def yahoo_chart(self, row, period, before=None):
        if period not in PERIODS:
            raise ValueError('不支持的图表周期')
        def fetch():
            import yfinance as yf
            interval, span, duration = PERIODS[period]
            ticker = yf.Ticker(row['symbol'])
            df = ticker.history(period=span, interval=interval, auto_adjust=False, actions=False, timeout=10)
            if df.empty:
                raise ValueError(row['symbol']+'：数据源未返回此周期行情，请检查网络或切换日线；不会显示其他标的的替代数据')
            metadata = ticker.history_metadata or {}
            candles = frame_candles(df, period)
            if not candles:
                raise ValueError('未取得有效行情')
            price = finite(metadata.get('regularMarketPrice')) or candles[-1]['close']
            previous = finite(metadata.get('chartPreviousClose') if interval=='1d' else metadata.get('previousClose'))
            # regularMarketPreviousClose is the daily comparison baseline, never start-of-range.
            previous = finite(metadata.get('regularMarketPreviousClose')) or (previous if interval=='1h' else None)
            stamp = finite(metadata.get('regularMarketTime'))
            return dict(instId=row['symbol'],environment='public',period=period,timezone='UTC',
                        source='Yahoo Finance · 可能延迟 · 未复权',currency=metadata.get('currency',row['currency']),
                        ticker=dict(last=price,open24h=previous,ts=stamp*1000 if stamp else candles[-1]['t']),
                        candles=candles,bar=str(candles[-1]['t']))
        result = self.cached(('chart',row['symbol'],period),10,fetch)
        all_bars=result['candles']
        if before is not None:
            available=[c for c in all_bars if c['t']<before]
            return dict(instId=row['symbol'],environment='public',period=period,candles=available[-300:],hasMore=len(available)>300)
        return dict(result,candles=all_bars[-300:])

    def cn_hk_chart(self, row, period, before=None, adjust='qfq'):
        """Multi-provider CN/HK klines with deep full-history pagination (Tencent QFQ / Sina / Yahoo / Eastmoney)."""
        from cn_market import (
            fetch_eastmoney_kline,
            fetch_sina_kline,
            fetch_tencent_fqkline,
            classify_cn_hk_symbol,
            analyze_limit_moves,
        )
        market = row.get('market', 'cn')
        sym = row['symbol']
        daily_plus = period in ('1Dutc', '3Dutc', '1Wutc', '1Mutc')

        def fetch_initial():
            errors = []
            if daily_plus:
                # 1) Tencent QFQ (640 bars/page, true QFQ, paginates back to IPO)
                try:
                    res = fetch_tencent_fqkline(row, period, adjust=adjust)
                    if len(res.get('allCandles') or res.get('candles') or []) >= 5:
                        return ('tencent', res)
                except Exception as exc:
                    errors.append(exc)
                # 2) Sina 1,023 daily bars (covers BSE 92xxxx where Tencent has limited history)
                if market == 'cn' and period in ('1Dutc', '3Dutc'):
                    try:
                        return ('sina', fetch_sina_kline(row, period))
                    except Exception as exc:
                        errors.append(exc)
                # 3) Eastmoney QFQ
                try:
                    return ('eastmoney', fetch_eastmoney_kline(row, period, adjust=adjust))
                except Exception as exc:
                    errors.append(exc)
            elif market == 'cn' and period in ('5m', '15m', '1H', '4H'):
                # 1) Sina Finance: fast (~80ms), reliable, 1,023 bars (>1 year of 1H, 3m of 15m, 1m of 5m)
                try:
                    return ('sina', fetch_sina_kline(row, period))
                except Exception as exc:
                    errors.append(exc)
                # 2) Yahoo Finance (730d = 2 years on 1H/4H, 60d on 5m/15m)
                try:
                    fb = self.yahoo_chart(row, period)
                    return ('yahoo', fb)
                except Exception as exc:
                    errors.append(exc)
                # 3) Eastmoney QFQ
                try:
                    return ('eastmoney', fetch_eastmoney_kline(row, period, adjust=adjust))
                except Exception as exc:
                    errors.append(exc)
            elif market == 'cn' and period == '1m':
                try:
                    return ('eastmoney', fetch_eastmoney_kline(row, period, adjust=adjust))
                except Exception as exc:
                    errors.append(exc)
            # HK intraday (or final fallback): Yahoo (730d on 1H/4H) -> Eastmoney
            try:
                fb = self.yahoo_chart(row, period)
                return ('yahoo', fb)
            except Exception as exc:
                errors.append(exc)
            try:
                return ('eastmoney', fetch_eastmoney_kline(row, period, adjust=adjust))
            except Exception as exc:
                errors.append(exc)
            raise errors[0]

        provider, result = self.cached(('cn_hk_chart', sym, period, adjust), 15, fetch_initial)

        if before is not None:
            if provider == 'yahoo':
                return self.yahoo_chart(row, period, before)
            all_bars = result.get('allCandles') or result.get('candles') or []
            older = [c for c in all_bars if c['t'] < before]
            # Paginate deeper from remote provider when cached window runs short
            if len(older) < 300 and provider in ('tencent', 'eastmoney') and (result.get('canPaginateRemote', True)):
                cursor_ts = older[0]['t'] if older else before
                def fetch_page():
                    if provider == 'tencent':
                        return fetch_tencent_fqkline(row, period, adjust=adjust, before=cursor_ts)
                    return fetch_eastmoney_kline(row, period, adjust=adjust, before=cursor_ts)
                try:
                    page = self.cached(('cn_hk_page', provider, sym, period, adjust, cursor_ts), 120, fetch_page)
                    extra = page.get('allCandles') or page.get('candles') or []
                    if extra:
                        with self.lock:
                            existing = result.get('allCandles') or result.get('candles') or []
                            result['allCandles'] = sorted({c['t']: c for c in extra + existing}.values(), key=lambda x: x['t'])
                    merged = sorted({c['t']: c for c in extra + older}.values(), key=lambda x: x['t'])
                    merged = [c for c in merged if c['t'] < before]
                    return dict(
                        instId=sym,
                        environment='public',
                        period=period,
                        candles=merged[-300:],
                        hasMore=len(merged) > 300 or bool(page.get('hasMore')),
                    )
                except Exception:
                    pass
            return dict(
                instId=sym,
                environment='public',
                period=period,
                candles=older[-300:],
                hasMore=len(older) > 300,
            )

        out = {k: v for k, v in result.items() if k != 'allCandles'}
        if 'cnRules' not in out:
            rules = classify_cn_hk_symbol(sym, market, row.get('name', ''))
            out['cnRules'] = rules
            out['limitStatus'] = analyze_limit_moves(out.get('candles', []), rules, out.get('ticker', {}).get('open24h'))
        return out

    def chart(self, row, period, before=None):
        if row.get('market') in ('cn', 'hk'):
            return self.cn_hk_chart(row, period, before)
        return self.yahoo_chart(row, period, before)

    def fast_quote(self, row, region='global'):
        """Lightweight single-symbol live quote for CN/HK (Eastmoney->Sina) and US/Commodity (Yahoo)."""
        market = row.get('market', '')
        from cn_market import market_session_status, fetch_cn_hk_quote
        sess = market_session_status(market)
        if market in ('cn', 'hk'):
            ttl = 2 if sess['session'] in ('open', 'auction') else 15
            snap = self.cached(('fast_quote', market, row['symbol']), ttl, lambda: fetch_cn_hk_quote(row))
            return {
                'instId': row['symbol'],
                'environment': 'public',
                'ticker': {
                    'last': snap['last'],
                    'open24h': snap.get('preClose'),
                    'ts': snap.get('ts') or int(time.time() * 1000),
                },
                'changeBasis': 'previousClose',
                'source': snap.get('source', '东方财富实时快照'),
                'currency': row.get('currency', 'CNY' if market == 'cn' else 'HKD'),
                'turnoverRatePct': snap.get('turnoverRatePct'),
                'volumeRatio': snap.get('volumeRatio'),
                'session': sess['session'],
                'sessionLabel': sess['sessionLabel'],
                'intervalSeconds': sess['intervalSeconds'],
                'delayed': sess['delayed'],
            }
        # US equities / commodity futures: Yahoo fast_info with chart fallback
        def fetch_yahoo_q():
            import yfinance as yf
            tk = yf.Ticker(row['symbol'])
            info = getattr(tk, 'fast_info', None)
            last = finite(info.get('lastPrice') if info else None)
            prev = finite(info.get('previousClose') if info else None) or finite(info.get('regularMarketPreviousClose') if info else None)
            if last and last > 0:
                return {
                    'last': last,
                    'open24h': prev,
                    'ts': int(time.time() * 1000),
                    'currency': (info.get('currency') if info else None) or row.get('currency', 'USD'),
                }
            q = self.yahoo_chart(row, '1H')
            return {
                'last': q['ticker']['last'],
                'open24h': q['ticker']['open24h'],
                'ts': q['ticker']['ts'],
                'currency': q.get('currency', row.get('currency', 'USD')),
            }
        q = self.cached(('fast_quote', market, row['symbol']), 8, fetch_yahoo_q)
        return {
            'instId': row['symbol'],
            'environment': 'public',
            'ticker': {'last': q['last'], 'open24h': q.get('open24h'), 'ts': q['ts']},
            'changeBasis': 'previousClose',
            'source': 'Yahoo Finance · 公开源',
            'currency': q.get('currency', row.get('currency', 'USD')),
            'session': sess['session'],
            'sessionLabel': sess['sessionLabel'],
            'intervalSeconds': sess['intervalSeconds'],
            'delayed': True,
        }


def frame_candles(df, period):
    """Aggregate in exchange local time; preserve session breaks and original UTC instants."""
    if period in ('4H','3Dutc'):
        rule='4h' if period=='4H' else '3D'
        df=df.resample(rule,origin='epoch').agg({'Open':'first','High':'max','Low':'min','Close':'last','Volume':'sum'}).dropna()
    duration=PERIODS[period][2]
    result=[]
    for stamp,r in df.iterrows():
        values=[finite(r[k]) for k in ('Open','High','Low','Close','Volume')]
        if any(v is None for v in values) or min(values[:4])<=0 or values[4]<0 or values[1]<max(values[:4]) or values[2]>min(values[:4]):
            continue
        t=int(stamp.timestamp()*1000)
        result.append(dict(t=t,open=values[0],high=values[1],low=values[2],close=values[3],volume=values[4],
                           confirmed=t+duration*1000<=time.time()*1000))
    return sorted({r['t']:r for r in result}.values(),key=lambda r:r['t'])
