import sys
from pathlib import Path
from unittest.mock import patch
import pytest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from symbols import Symbols,item,matches,frame_candles
import app


def test_search_aliases_markets_and_identity():
    s=Symbols()
    with patch.object(s,'catalogue',return_value=([item('BTC-USDT','crypto','比特币','OKX','bitebi btb','SPOT')],[])):
        assert s.search('btb')['items'][0]['symbol']=='BTC-USDT'
        assert s.search('gzmt','cn')['items'][0]['symbol']=='600519.SS'
        assert s.search('英伟达','us')['items'][0]['symbol']=='NVDA'
        assert s.search('pingan','cn')['total']==2
        assert s.search('BTC/USDT')['total']==1
    with pytest.raises(ValueError):s.resolve('NVDA','crypto')
    with pytest.raises(ValueError):s.search('x'*81)
    s.pool.shutdown()


def test_hourly_aggregation_and_timestamp():
    import pandas as pd
    df=pd.DataFrame(dict(Open=[1,2,3,4],High=[2,3,4,5],Low=[.5,1,2,3],Close=[1.5,2.5,3.5,4.5],Volume=[10]*4),index=pd.date_range('2026-01-01',periods=4,freq='h',tz='Asia/Shanghai'))
    rows=frame_candles(df,'4H');assert len(rows)==1
    assert rows[0]['open']==1 and rows[0]['close']==4.5 and rows[0]['volume']==40
    assert rows[0]['t']==int(df.index[0].timestamp()*1000)


def test_external_charts_history_and_missing_data():
    import pandas as pd
    s=Symbols();row=s.resolve('NVDA','us')
    df=pd.DataFrame(dict(Open=[10]*400,High=[12]*400,Low=[9]*400,Close=[11]*400,Volume=[2]*400),index=pd.date_range('2026-01-01',periods=400,freq='h',tz='UTC'))
    with patch('yfinance.Ticker') as ticker:
        ticker.return_value.history.return_value=df
        ticker.return_value.history_metadata={'regularMarketPrice':11,'regularMarketPreviousClose':10,'regularMarketTime':int(df.index[-1].timestamp()),'currency':'USD'}
        chart=s.yahoo_chart(row,'1H');assert len(chart['candles'])==300
        history=s.yahoo_chart(row,'1H',chart['candles'][0]['t']);assert len(history['candles'])==100 and not history['hasMore']
        assert chart['environment']=='public' and chart['ticker']['open24h']==10
        assert ticker.return_value.history.call_count==1
    s.pool.shutdown()


def test_analysis_only_boundaries(tmp_path):
    e=app.Engine(tmp_path)
    with pytest.raises(app.Problem,match='配置'):e.analyze_symbol({'symbol':'NVDA','market':'us'})
    e.ai={'provider':'ollama','quick_model':'test'}
    with patch.object(e.research,'start_symbol',return_value={'id':'test','source':'symbol'}) as start:
        assert e.analyze_symbol({'symbol':'NVDA','market':'us','timeframe':'1h'})['source']=='symbol'
        assert start.call_args.args[0]['symbol']=='NVDA'
    with pytest.raises(app.Problem):e.analyze_symbol({'symbol':'NVDA','market':'us','timeframe':'5m'})
    with patch.object(e.research,'get',return_value={'source':'symbol'}):
        with pytest.raises(app.Problem):e.preview({'research_id':'test'})
    e.symbols.pool.shutdown();e.store.db.close()
