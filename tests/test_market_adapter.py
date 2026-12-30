import sys
from pathlib import Path
from unittest.mock import Mock, patch
import pytest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from market_data import MarketData,normalize_symbol

@pytest.fixture
def engine():
    e=Mock();e.region='global';e.connected=False
    e.market.return_value={'instId':'BTC-USDT','period':'1H','environment':'live','candles':[{'t':1}]}
    e.market_history.return_value={'instId':'BTC-USDT','period':'1H','environment':'live','candles':[]}
    e.symbols.resolve.side_effect=lambda s,m,r:{'symbol':s,'market':m,'kind':''}
    e.symbols.yahoo_chart.side_effect=lambda row,p,b:{'instId':row['symbol'],'period':p,'environment':'public','candles':[{'t':1}],'source':'Yahoo Finance','currency':'USD'}
    return e

def test_normalization():
    for s,m,expected in [(' btc/usdt ','crypto','BTC-USDT'),('SOL','crypto','SOL-USDT'),('600519','cn','600519.SS'),('000858','cn','000858.SZ'),('CL','commodity','CL=F'),('NVDA','us','NVDA')]:
        assert normalize_symbol(s,m)==expected
    for s,m in [('', 'us'),('NVDA','bad'),('123456','cn')]:
        with pytest.raises(ValueError):normalize_symbol(s,m)

def test_crypto_uses_existing_provider_without_catalogue(engine):
    result=MarketData(engine).kline('BTC','crypto','1h')
    engine.market.assert_called_once_with('BTC-USDT','1H')
    engine.symbols.resolve.assert_not_called()
    assert result['refreshSeconds']==5 and result['quoteRefreshSeconds']==2 and result['changeBasis']=='24h'
    MarketData(engine).kline('BTC','crypto','1h',1700000000000)
    engine.market_history.assert_called_once_with('BTC-USDT','1H',1700000000000)

@pytest.mark.parametrize('s,m,expected',[('NVDA','us','NVDA'),('600519','cn','600519.SS'),('CL','commodity','CL=F')])
def test_external_identity(engine,s,m,expected):
    result=MarketData(engine).kline(s,m,'1d')
    assert result['instId']==expected and result['period']=='1Dutc'
    assert result['delayed'] and result['refreshSeconds']==15
    assert result['changeBasis']=='previousClose'
    engine.market.assert_not_called()

def test_errors_never_substitute_other_product(engine):
    for symbol,market,tf in [('XAU-USD','commodity','1h'),('XAG-USD','commodity','1h'),('BTC-USDT','commodity','1h'),('BTC','crypto','2m')]:
        with pytest.raises(ValueError):MarketData(engine).kline(symbol,market,tf)
    engine.market.assert_not_called();engine.symbols.yahoo_chart.assert_not_called()

def test_quote_is_public_and_preserves_timestamp(engine):
    with patch('app.OKX') as client:
        client.return_value.environment='live';client.return_value.ticker.return_value={'last':'90','ts':'1710000000000'}
        result=MarketData(engine).quote('BTC','crypto')
        assert result['ticker']['ts']=='1710000000000' and result['instId']=='BTC-USDT'
        client.assert_called_once_with('global','live');client.return_value.ticker.assert_called_once_with('BTC-USDT')
    with pytest.raises(ValueError):MarketData(engine).quote('BTC-USDT','commodity')


def test_canceled_read_does_not_send_second_error_response():
    from app import Handler
    handler=Mock()
    handler.wfile.write.side_effect=BrokenPipeError()
    Handler.respond(handler,{'instId':'NVDA'})
    handler.send_response.assert_called_once_with(200)
