import json
import tempfile
import threading
import unittest
import urllib.request
import urllib.error
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app


class HTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.engine = app.Engine(cls.tmp.name)
        cls.server = app.ThreadingHTTPServer(("127.0.0.1",0),app.Handler)
        cls.server.engine, cls.server.token, cls.server.csrf = cls.engine, "test-session", "test-csrf"
        cls.base = "http://127.0.0.1:%d" % cls.server.server_port
        threading.Thread(target=cls.server.serve_forever,daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.engine.store.db.close();cls.tmp.cleanup()

    def request(self, path, data=None, headers=None, session=True):
        h = {"Cookie":"harbor_%s=test-session" % self.server.server_port} if session else {}
        if data is not None:
            h.update({"Content-Type":"application/json","X-Harbor-Token":"test-csrf"})
        h.update(headers or {})
        req = urllib.request.Request(self.base + path,headers=h,data=json.dumps(data).encode() if data is not None else None)
        try:
            with urllib.request.urlopen(req,timeout=2) as r:
                return r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
            return e.code,e.headers,e.read()

    def test_unified_market_routes(self):
        from unittest.mock import patch
        for path in ['/api/capabilities','/api/market/kline?symbol=NVDA&market=us','/api/market/quote?symbol=BTC-USDT&market=crypto','/api/market/stream?symbol=BTC-USDT&market=crypto']:
            self.assertEqual(self.request(path,session=False)[0],400)
        code,_,raw=self.request('/api/capabilities')
        self.assertEqual(code,200)
        features = json.loads(raw)['features']
        self.assertIn('market/kline',features)
        self.assertIn('market/stream',features)
        # Invalid stream timeframe returns 400 JSON before SSE headers
        self.assertEqual(self.request('/api/market/stream?symbol=BTC-USDT&market=crypto&timeframe=2m')[0],400)
        with patch.object(self.engine.market_data,'kline',return_value={'instId':'NVDA'}) as read:
            code,_,raw=self.request('/api/market/kline?symbol=NVDA&market=us&timeframe=1h')
            self.assertEqual(code,200);self.assertEqual(json.loads(raw)['instId'],'NVDA')
            read.assert_called_once_with('NVDA','us','1h',None)
        with patch.object(self.engine.market_data,'quote',return_value={'instId':'BTC-USDT'}) as read:
            self.assertEqual(self.request('/api/market/quote?symbol=BTC-USDT&market=crypto')[0],200)
            read.assert_called_once_with('BTC-USDT','crypto')

    def test_symbol_routes_and_csrf(self):
        from unittest.mock import patch
        with patch.object(self.engine.symbols,'search',return_value={'items':[],'warnings':[]}) as search:
            code,_,raw=self.request('/api/symbols?q=NVDA&market=us')
            self.assertEqual(code,200)
            search.assert_called_once_with('NVDA','us','','global')
        payload={'symbol':'NVDA','market':'us','timeframe':'1h'}
        self.assertEqual(self.request('/api/agents/analyze',payload,headers={'X-Harbor-Token':'wrong'})[0],400)
        with patch.object(self.engine,'analyze_symbol',return_value={'id':'test','source':'symbol'}) as start:
            code,_,raw=self.request('/api/agents/analyze',payload)
            self.assertEqual(code,200);start.assert_called_once_with(payload)

    def test_direct_research_route(self):
        from unittest.mock import patch
        payload={'symbol':'NVDA','market':'us'}
        self.assertEqual(self.request('/api/agents/research',payload,headers={'X-Harbor-Token':'wrong'})[0],400)
        with patch.object(self.engine,'research_symbol',return_value={'id':'research-test'}) as start:
            code,_,raw=self.request('/api/agents/research',payload)
            self.assertEqual(code,200);start.assert_called_once_with(payload)

    def test_chat_stream_and_csrf(self):
        from unittest.mock import patch
        payload={'symbol':'BTC-USDT','market':'crypto','timeframe':'1h','prompt':'测试问题',
                 'chart':{'symbol':'BTC-USDT','period':'1H'}}
        self.assertEqual(self.request('/api/tradingagents/chat',payload,headers={'X-Harbor-Token':'wrong'})[0],400)
        job={'id':'chat-test','status':'complete','stage':'final_trade_decision','reports':{'final_trade_decision':'测试结论'}}
        with patch.object(self.engine,'ai',{'provider':'test'}), patch.object(self.engine.symbols,'resolve',return_value={'symbol':'BTC-USDT'}), patch.object(self.engine.research,'start_chat',return_value=job), patch.object(self.engine.research,'get',return_value=job):
            code,headers,raw=self.request('/api/tradingagents/chat',payload)
            self.assertEqual(code,200);self.assertIn('text/event-stream',headers['Content-Type'])
            self.assertIn(b'event: done',raw);self.assertIn('测试结论',raw.decode())

    def test_unauthed_account_data_unavailable(self):
        self.assertEqual(self.request('/api/status',session=False)[0],400)

    def test_session_cookie_is_specific_to_this_port(self):
        self.assertEqual(self.request('/api/status',headers={'Cookie':'harbor=test-session'})[0],400)
        wrong = 'harbor_%s=test-session' % (self.server.server_port + 1)
        self.assertEqual(self.request('/api/status',headers={'Cookie':wrong})[0],400)
        # urllib follows the 303 without storing cookies, so inspect the launch response directly.
        class NoFollow(urllib.request.HTTPRedirectHandler):
            def redirect_request(self,*args,**kwargs):
                return None
        req=urllib.request.Request(self.base+'/launch?token=test-session')
        with self.assertRaises(urllib.error.HTTPError) as result:
            urllib.request.build_opener(NoFollow()).open(req,timeout=2)
        cookie=result.exception.headers['Set-Cookie']
        self.assertEqual(result.exception.code,303)
        self.assertTrue(cookie.startswith('harbor_%s=test-session;' % self.server.server_port))
        self.assertIn('HttpOnly',cookie);self.assertIn('SameSite=Strict',cookie)

    def test_market_history_route_and_cursor_validation(self):
        from unittest.mock import patch
        page={'instId':'XAUT-USDT','environment':'live','period':'4H','candles':[],'hasMore':False}
        with patch.object(self.engine,'market_history',return_value=page) as history:
            code,_,raw=self.request('/api/market-history?inst=XAUT-USDT&period=4H&before=1700000000000')
            self.assertEqual(code,200);self.assertEqual(json.loads(raw),page)
            history.assert_called_once_with('XAUT-USDT','4H','1700000000000')
        with patch('app.OKX') as client:
            code,_,raw=self.request('/api/market-history?inst=BTC-USDT&period=1H&before=junk')
            self.assertEqual(code,400);self.assertIn('毫秒',json.loads(raw)['error'])
            client.assert_not_called()

    def test_session_and_initial_state(self):
        code,_,raw = self.request('/api/status')
        self.assertEqual(code,200)
        state = json.loads(raw)
        self.assertFalse(state['connected']);self.assertFalse(state['enabled'])
        self.assertNotIn('secret',state)

    def test_cross_origin_and_rebinding_blocked(self):
        self.assertEqual(self.request('/api/status',headers={'Origin':'https://other.example'})[0],400)
        self.assertEqual(self.request('/api/status',headers={'Host':'other.example'})[0],400)
        self.assertEqual(self.request('/api/status',headers={'Sec-Fetch-Site':'cross-site'})[0],400)

    def test_mutation_needs_csrf(self):
        self.assertEqual(self.request('/api/auto',{'enabled':False},headers={'X-Harbor-Token':'wrong'})[0],400)
        self.assertEqual(self.request('/api/auto',{'enabled':False},headers={'Content-Type':'text/plain'})[0],400)

    def test_unconnected_order_and_auto_fail_closed(self):
        for route,data in [('/api/preview',{'inst':'BTC-USDT','side':'buy','amount':'100'}),('/api/auto',{'enabled':True,'confirmation':'ENABLE_AUTO','environment':'demo'})]:
            code,_,raw = self.request(route,data)
            self.assertEqual(code,400);self.assertIn('error',json.loads(raw))

    def test_static_content_and_no_path_traversal(self):
        code,headers,raw = self.request('/')
        self.assertEqual(code,200);self.assertIn(b'Harbor',raw)
        self.assertIn("frame-ancestors 'none'",headers['Content-Security-Policy'])
        self.assertEqual(self.request('/../app.py')[0],404)
        self.assertEqual(self.request('/data/harbor.sqlite3')[0],404)

    def test_daily_briefing_needs_model_and_csrf(self):
        code,_,raw = self.request('/api/briefing', {'topics':['BTC-USD']})
        self.assertEqual(code,400)
        self.assertIn('配置',json.loads(raw)['error'])
        self.assertEqual(self.request('/api/briefing',{},headers={'X-Harbor-Token':'wrong'})[0],400)

    def test_daily_briefing_returns_job_and_separate_history(self):
        from unittest.mock import patch
        job = {'id':'briefing-test','source':'briefing','status':'queued','date':'2026-10-16',
               'reports':{},'events':[],'evidence':{},'rating':None}
        with patch.object(self.engine.research,'start_briefing',return_value=job) as start:
            code,_,raw=self.request('/api/briefing',{'topics':['XAUT-USD']})
            self.assertEqual(code,200);self.assertEqual(json.loads(raw)['source'],'briefing')
            self.assertEqual(start.call_args.args[1],['XAUT-USD'])
        with patch.object(self.engine.research,'recent_briefings',return_value=[job]):
            code,_,raw=self.request('/api/status');state=json.loads(raw)
            self.assertEqual(len(state['briefings']),1)
            self.assertNotIn('reports',state['briefings'][0])
            self.assertFalse(state['research'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
