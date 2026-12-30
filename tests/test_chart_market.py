import time
import pytest
from test_engine import FakeOKX
import app

@pytest.mark.parametrize('period',['1H','4H','1Dutc','3Dutc','1Wutc','1Mutc'])
def test_period_routes_and_preserves_ohlcv(tmp_path,period):
    fake=FakeOKX()
    original=fake.call
    calls=[]
    def call(path,params=None,**kwargs):
        if path.endswith('/candles'):
            calls.append(params)
            return [[str(int(time.time()*1000)),'100','110','90','105','200','0','0','0']]
        return original(path,params,**kwargs)
    fake.call=call
    e=app.Engine(tmp_path,fake);e.connected=True
    try:
        result=e.market('BTC-USDT',period)
        assert calls[0]['bar']==period
        assert result['candles'][0]['open']==100
        assert result['candles'][0]['high']==110
        assert result['candles'][0]['volume']==200
        assert result['candles'][0]['confirmed'] is False
        assert not fake.submissions
    finally:e.store.db.close()

def test_invalid_period_rejected_before_network(tmp_path):
    e=app.Engine(tmp_path,FakeOKX())
    try:
        with pytest.raises(app.Problem):e.market('BTC-USDT','junk')
    finally:e.store.db.close()


def test_quote_and_candles_are_requested_concurrently(tmp_path):
    import threading
    gate = threading.Barrier(2, timeout=2)
    fake = FakeOKX()
    original_ticker = fake.ticker
    def ticker(inst):
        gate.wait()
        return original_ticker(inst)
    def call(path, params=None, **kwargs):
        assert path == '/api/v5/market/candles'
        gate.wait()
        return [[str(int(time.time()*1000)), '100', '110', '90', '105', '200', '0', '0', '0']]
    fake.ticker, fake.call = ticker, call
    e = app.Engine(tmp_path, fake)
    e.connected = True
    try:
        result = e.market('BTC-USDT')
        assert result['candles'][0]['close'] == 105
        assert not fake.submissions
    finally:
        e.store.db.close()
