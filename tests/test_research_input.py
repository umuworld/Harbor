"""Resolve direct research input deterministically without paid model calls."""
import sys
from pathlib import Path
from unittest.mock import Mock
import pytest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app import Engine, Problem


def engine(rows):
    e=object.__new__(Engine);e.enabled=False;e.ai={'provider':'test'};e.region='global';e.symbols=Mock();e.symbols.search.return_value={'items':rows};e.analyze_symbol=Mock(return_value={'id':'created'})
    return e


@pytest.mark.parametrize('query,market,rows,expected',[
    (' nvda ','us',[{'symbol':'NVDA','market':'us'}],'NVDA'),
    ('600519','cn',[{'symbol':'600519.SS','market':'cn'}],'600519.SS'),
    ('BTC','crypto',[{'symbol':'BTC-USDT','market':'crypto','kind':'SPOT'},{'symbol':'BTC-USDT-SWAP','market':'crypto','kind':'SWAP'}],'BTC-USDT'),
    ('yingweida','us',[{'symbol':'NVDA','market':'us'}],'NVDA')])
def test_resolve(query,market,rows,expected):
    e=engine(rows);assert e.research_symbol({'symbol':query,'market':market})['id']=='created'
    e.analyze_symbol.assert_called_once_with({'symbol':expected,'market':market})


def test_ambiguous_missing_empty_and_market_rejected():
    for query,market,rows in [('', 'us', []),('NVDA','bad',[]),('nonsense','us',[]),('银行','cn',[{'symbol':'1','market':'cn'},{'symbol':'2','market':'cn'}])]:
        e=engine(rows)
        with pytest.raises(Problem):e.research_symbol({'symbol':query,'market':market})
        e.analyze_symbol.assert_not_called()


def test_missing_model_does_not_search_or_bill():
    e=engine([]);e.ai=None
    with pytest.raises(Problem):e.research_symbol({'symbol':'NVDA','market':'us'})
    e.symbols.search.assert_not_called();e.analyze_symbol.assert_not_called()
