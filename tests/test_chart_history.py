from unittest.mock import Mock, patch

import pytest
from test_engine import FakeOKX
import app


CURSOR = 1700000000000


def candle(timestamp, **changes):
    row = [str(timestamp), '100', '110', '90', '105', '200', '0', '0', '1']
    for field, value in changes.items():
        row[int(field)] = value
    return row


@pytest.fixture
def engine(tmp_path):
    client = FakeOKX()
    client.call = Mock(return_value=[])
    client.ticker = Mock(side_effect=AssertionError('History must not fetch a ticker'))
    e = app.Engine(tmp_path, client)
    e.connected = True
    yield e
    e.store.db.close()


@pytest.mark.parametrize('period', ['1H', '4H', '1Dutc', '3Dutc', '1Wutc', '1Mutc'])
def test_history_public_page_uses_older_cursor_and_retains_short_pages(engine, period):
    engine.client.call.return_value = [candle(CURSOR - 3600000)]
    page = engine.market_history('BTC-USDT-SWAP', period, str(CURSOR))
    engine.client.call.assert_called_once_with('/api/v5/market/history-candles',
        {'instId': 'BTC-USDT-SWAP', 'bar': period, 'after': str(CURSOR), 'limit': '300'})
    assert page['environment'] == 'demo'
    assert page['period'] == period
    assert page['instId'] == 'BTC-USDT-SWAP'
    assert page['hasMore'] is True
    assert page['candles'][0] == dict(t=CURSOR-3600000, open=100, high=110, low=90,
                                    close=105, volume=200, confirmed=True)
    assert not engine.client.submissions


def test_history_sort_deduplicate_and_exclude_boundary_and_newer_rows(engine):
    engine.client.call.return_value = [candle(CURSOR), candle(CURSOR-1), candle(CURSOR+1),
                                       candle(CURSOR-3), candle(CURSOR-1), candle(CURSOR-2)]
    page = engine.market_history('BTC-USDT', before=CURSOR)
    assert [row['t'] for row in page['candles']] == [CURSOR-3, CURSOR-2, CURSOR-1]
    assert page['hasMore'] is True


@pytest.mark.parametrize('rows', [[], [candle(CURSOR)], [candle(CURSOR+1)]])
def test_history_end_is_empty_and_cannot_loop_on_nonadvancing_response(engine, rows):
    engine.client.call.return_value = rows
    assert engine.market_history('XAUT-USDT', before=CURSOR)['hasMore'] is False


def test_history_can_load_years_old_data_without_latest_staleness_checks(engine):
    engine.client.call.return_value = [candle(1600000000000)]
    result = engine.market_history('BTC-USDT', before=CURSOR)
    assert result['candles'][0]['t'] == 1600000000000
    engine.client.ticker.assert_not_called()


@pytest.mark.parametrize('cursor', [None, '', 'junk', '1.5', 1.5, True, '0', '-1',
                                   '1&limit=999', ' 123 ', '１２３', '9'*80, 8640000000000001])
def test_invalid_cursor_fails_before_any_network(engine, cursor):
    with pytest.raises(app.Problem, match='毫秒'):
        engine.market_history('BTC-USDT', before=cursor)
    engine.client.call.assert_not_called()
    engine.client.ticker.assert_not_called()


@pytest.mark.parametrize('inst,period', [('BTC-USDT?x=1','1H'), ('BTC-USD','1H'),
                                      ('BTC-USDT','2m'), ('BTC-USDT',None)])
def test_invalid_history_product_and_period_fail_before_network(engine, inst, period):
    with pytest.raises(app.Problem):
        engine.market_history(inst, period, CURSOR)
    engine.client.call.assert_not_called()


@pytest.mark.parametrize('field,value', [(1, 'NaN'), (2, '1e999'), (2, '99'),
                                       (3, '106'), (4, '-1'), (5, '-1'), (5, 'inf'),
                                       (0, 'bad-timestamp'), (8, 'bad-confirm')])
def test_history_and_latest_share_strict_ohlcv_validation(engine, field, value):
    row = candle(CURSOR-1)
    row[field] = value
    engine.client.call.return_value = [row]
    with pytest.raises(app.Problem):
        engine.market_history('BTC-USDT', before=CURSOR)
    with pytest.raises(app.Problem):
        app.chart_candles([row])


def test_unconnected_history_uses_selected_region_live_public_client(engine):
    engine.connected = False
    engine.region = 'eea'
    public = FakeOKX()
    public.environment = 'live'
    public.call = Mock(return_value=[])
    with patch('app.OKX', return_value=public) as factory:
        page = engine.market_history('BTC-USDT', before=CURSOR)
        factory.assert_called_once_with('eea', 'live')
    assert page['environment'] == 'live'
    engine.client.call.assert_not_called()
