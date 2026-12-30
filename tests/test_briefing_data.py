import sys
from pathlib import Path
from datetime import datetime, timezone
from unittest.mock import Mock
import pytest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import briefing_data as bd
import ta_bridge
import app


def article(title='Bitcoin market rises', publisher='Publisher', date='2026-11-10T12:00:00+00:00', url='https://example.com/a'):
    return dict(title=title,publisher=publisher,published_at=date,url=url,channel=publisher,summary='',content_level='feed_excerpt')


def test_dated_feed_metadata_and_unsafe_links():
    raw=b'''<rss><channel><item><title>Bitcoin rises - Reuters</title><source>Reuters</source><link>https://news.google.com/a</link><pubDate>Tue, 10 Nov 2026 12:00:00 GMT</pubDate></item><item><title>Undated</title><link>https://example.com</link></item><item><title>Bad</title><link>javascript:alert(1)</link><pubDate>Tue, 10 Nov 2026 12:00:00 GMT</pubDate></item></channel></rss>'''
    rows=bd.parse_feed(raw,'Google News')
    assert len(rows)==1 and rows[0]['publisher']=='Reuters'
    assert rows[0]['title']=='Bitcoin rises'
    assert rows[0]['published_at']=='2026-11-10T12:00:00+00:00'
    with pytest.raises(ValueError):bd.parse_feed(b'<!DOCTYPE rss><rss/>','x')


def test_filter_dates_relevance_dedup_and_quota():
    rows=[article(),article(url='https://different/a'),article('GTA VI launch',url='https://a/game'),article('Bitcoin future',date='2099-01-01T00:00:00+00:00')]
    rows += [article('Bitcoin '+str(i),url='https://example.com/'+str(i)) for i in range(12)]
    selected=bd.select_articles(rows,'bitcoin',datetime(2026,11,9,tzinfo=timezone.utc),datetime(2026,11,12,tzinfo=timezone.utc))
    assert len(selected)==5 and len({r['title'] for r in selected})==5
    assert all('GTA' not in r['title'] and 'future' not in r['title'] for r in selected)


def test_source_failure_falls_back_and_records_health():
    def fetch(url,channel):
        if channel=='CoinDesk':raise OSError('secret must never appear')
        return [article(title='Bitcoin '+channel,publisher=channel,url='https://example.com/'+channel)]
    adapter=bd.BriefingData(fetcher=fetch)
    answer=adapter.news('BTC-USD','2026-11-09','2026-11-12')
    health=adapter.evidence_since(0,0)
    assert 'Google News' in answer and 'secret' not in answer
    assert health['news']=='limited' and health['publisher_count']==2
    assert health['macro']=='missing_key'
    assert ta_bridge.briefing_quality({'topics':{'a':{'data_quality':health}}})=='limited'


def test_all_failed_is_not_no_news_or_success():
    def fail(*a):raise TimeoutError('private')
    adapter=bd.BriefingData(fetcher=fail)
    assert adapter.news('BTC-USD','2026-11-09','2026-11-12').startswith('DATA_UNAVAILABLE')
    health=adapter.evidence_since(0,0)
    assert health['news']=='unavailable'
    assert ta_bridge.briefing_quality({'topics':{'a':{'data_quality':health}}})=='unavailable'
    assert ta_bridge.briefing_quality({'topics':{'a':{}}})=='unknown'


def test_fred_config_in_memory_only_and_passed_to_worker(tmp_path,monkeypatch):
    e=app.Engine(tmp_path)
    try:
        key='a'*32
        assert e.set_data_sources({'fred_key':key})['fred_configured']
        assert key not in str(e.status())
        e.research.start_briefing=Mock(return_value={})
        e.daily_briefing({'topics':['BTC-USD']})
        assert e.research.start_briefing.call_args.args[-1]=={'fred_key':key}
        assert key not in (tmp_path/'harbor.sqlite3').read_bytes().decode('latin1')
        e.set_data_sources({'fred_key':''})
        assert e.data_sources['fred_key']==key
        e.set_data_sources({'clear_fred':True})
        assert not e.data_sources
        with pytest.raises(app.Problem):e.set_data_sources({'fred_key':'bad'})
    finally:e.research.close();e.store.db.close()


def test_fred_success_and_errors_are_sanitized(monkeypatch):
    from tradingagents.dataflows.vendors import fred
    adapter=bd.BriefingData('a'*32)
    monkeypatch.setattr(fred,'get_macro_data',lambda *a,**kw:'## FRED: CPI\n100')
    assert adapter.macro('cpi','2026-11-10').startswith('## FRED:')
    def fail(*a,**kw):raise ValueError('secret')
    monkeypatch.setattr(fred,'get_macro_data',fail)
    assert 'secret' not in adapter.macro('cpi','2026-11-10')
    assert adapter.evidence_since(0,0)['macro']=='unavailable'
