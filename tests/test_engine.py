import copy
import json
import tempfile
import time
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app


SPOT = {"instId":"BTC-USDT", "instType":"SPOT", "state":"live", "baseCcy":"BTC", "quoteCcy":"USDT", "lotSz":"0.0001", "minSz":"0.0001", "tickSz":"0.1"}
SWAP = {"instId":"BTC-USDT-SWAP", "instType":"SWAP", "state":"live", "settleCcy":"USDT", "ctType":"linear", "ctVal":"0.01", "ctValCcy":"BTC", "lotSz":"1", "minSz":"1", "tickSz":"0.1"}


class FakeOKX:
    def __init__(self):
        self.offset = 0
        self.base, self.environment = "https://www.okx.com", "demo"
        self.price = "10000"
        self.positions = []
        self.details = [{"ccy":"USDT", "cashBal":"10000", "availBal":"10000"}]
        self.config = {"uid":"test-user", "posMode":"net_mode", "perm":"read_only,trade"}
        self.leverage = "2"
        self.orders = {}
        self.submissions = []
        self.fail_submit = False
        self.not_found = False
        self.reject = False
        self.fill_ratio = Decimal(1)
        self.base_fee_rate = Decimal(0)
        self.candle_bull = True

    def ticker(self, inst):
        return {"instId":inst,"last":self.price,"bidPx":self.price,"askPx":self.price,"open24h":self.price,"ts":str(int(time.time()*1000))}

    def sync(self):
        pass

    def call(self, path, params=None, body=None, private=False):
        if path.endswith("/instruments"):
            return [copy.deepcopy(SWAP if params["instType"] == "SWAP" else SPOT)]
        if path.endswith("/balance"):
            return [{"details":copy.deepcopy(self.details),"totalEq":"10000"}]
        if path.endswith("/positions"):
            return copy.deepcopy(self.positions)
        if path.endswith("/config"):
            return [copy.deepcopy(self.config)]
        if path.endswith("/leverage-info"):
            return [{"lever":self.leverage}]
        if path.endswith("/candles"):
            end = int(time.time()//3600)*3600000 - 3600000
            return [[str(end-i*3600000),"100","210","90",str(100 + (100-i if self.candle_bull else i)),"0","0","0","1"] for i in range(100)]
        if path.endswith("/order") and body is not None:
            self.submissions.append(copy.deepcopy(body))
            if self.reject:
                return [{"sCode":"51000"}]
            qty = Decimal(body["sz"]) * self.fill_ratio
            record = {"ordId":"fake-" + body["clOrdId"], "state":"filled" if self.fill_ratio == 1 else "canceled", "accFillSz":str(qty), "avgPx":body["px"], "fee":"0", "feeCcy":"USDT"}
            if not body["instId"].endswith("SWAP") and body["side"] == "buy":
                record["fee"], record["feeCcy"] = str(-qty*self.base_fee_rate), "BTC"
            self.orders[body["clOrdId"]] = record
            sign = 1 if body["side"] == "buy" else -1
            if body["instId"].endswith("SWAP"):
                old = Decimal(self.positions[0]["pos"]) if self.positions else Decimal(0)
                self.positions = [{"instId":body["instId"],"pos":str(old+qty*sign),"mgnMode":"isolated"}]
            else:
                old = next((r for r in self.details if r["ccy"] == "BTC"), None)
                if old is None:
                    old = {"ccy":"BTC","cashBal":"0","availBal":"0"};self.details.append(old)
                fee = Decimal(record["fee"]) if record["feeCcy"] == "BTC" else Decimal(0)
                old["cashBal"] = old["availBal"] = str(Decimal(old["cashBal"])+qty*sign+fee)
            if self.fail_submit:
                raise app.Problem("timeout")
            return [{"sCode":"0","ordId":record["ordId"]}]
        if path.endswith("/order"):
            if self.not_found:
                raise app.Problem("not found")
            return [copy.deepcopy(self.orders[params["clOrdId"]])]
        if path.endswith("/cancel-order"):
            return [{"sCode":"0"}]
        raise AssertionError(path)


class FakeResearch:
    def __init__(self):
        self.jobs = {}
        self.rating = 'Overweight'
    def health(self): return {'installed':True}
    def recent(self, account): return []
    def recent_symbols(self): return []
    def recent_briefings(self): return [copy.deepcopy(j) for j in self.jobs.values() if j.get('source') == 'briefing']
    def close(self): pass
    def cancel(self, jid): self.jobs[jid]['status'] = 'canceled'
    def get(self, jid): return copy.deepcopy(self.jobs[jid])
    def start(self, inst, model, account='', environment='live', region='global', source='manual'):
        jid = str(len(self.jobs)+1)
        self.jobs[jid] = dict(id=jid, inst=inst, account=account, environment=environment, status='complete',
                              rating=self.rating, finished=time.time(), settings=dict(model))
        return self.get(jid)


class EngineTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.fake = FakeOKX()
        self.e = app.Engine(self.tmp.name, self.fake)
        self.e.connected, self.e.account = True, "fake-account"
        self.e.account_config = self.fake.config
        self.e.research = FakeResearch()
        self.e.ai = {'revision':'test'}
        self.e.save_limits({"order":"1000","daily":"5000","position":"2000","leverage":"3","slippage":"0.2"})

    def tearDown(self):
        self.e.store.db.close()
        self.tmp.cleanup()

    def preview(self, **kwargs):
        return self.e.preview(dict(inst="BTC-USDT",side="buy",amount="100",**kwargs))

    def strategy(self, inst="BTC-USDT"):
        self.e.save_strategy({"inst":inst,"amount":"200","interval":"60"})

    def enable(self):
        review = self.e.auto_review()
        self.e.toggle_auto({"enabled":True,"id":review["id"],"confirmation":"ENABLE_AUTO","environment":self.e.environment,"phrase":"启用实盘自动交易"})

    def cycle(self, force=False):
        if force:
            s = self.e.strategy();s['next_run'] = 0
            self.e.store.put('strategy:' + self.e.account, s)
        self.e.auto_tick()
        self.e.auto_tick()

    def test_review_rating_never_executes(self):
        self.e.research.rating = 'REVIEW';self.strategy();self.enable()
        with self.assertRaises(app.Problem): self.cycle()
        self.assertFalse(self.fake.submissions)

    def test_auto_cancellation_prevents_execution(self):
        self.strategy();self.enable();self.e.auto_tick()
        self.e.toggle_auto({'enabled':False});self.e.auto_tick()
        self.assertFalse(self.fake.submissions)

    def test_auto_stale_or_changed_model_report_rejected(self):
        self.strategy();self.enable();self.e.auto_tick()
        jid = self.e.strategy()['active_job']
        self.e.research.jobs[jid]['finished'] -= 901
        with self.assertRaises(app.Problem): self.e.auto_tick()
        self.e.research.jobs[jid]['finished'] = time.time()
        self.e.ai['revision'] = 'changed'
        with self.assertRaises(app.Problem): self.e.auto_tick()
        self.assertFalse(self.fake.submissions)

    def test_sell_rating_cannot_open_short(self):
        j = self.e.research.start('BTC-USDT-SWAP', self.e.ai, self.e.account, self.e.environment)
        self.e.research.jobs[j['id']]['rating'] = 'Sell'
        with self.assertRaises(app.Problem):
            self.e.preview({'inst':'BTC-USDT-SWAP','side':'sell','amount':'200','research_id':j['id']})
        self.assertFalse(self.fake.submissions)

    def test_underweight_reduces_half_once(self):
        self.strategy();self.enable();self.cycle()
        initial = Decimal(self.e.strategy()['inventory'])
        self.e.research.rating = 'Underweight';self.cycle(force=True)
        self.assertAlmostEqual(Decimal(self.e.strategy()['inventory']), initial / 2, delta=Decimal('0.0001'))
        self.e.auto_tick();self.assertEqual(len(self.fake.submissions), 2)

    def test_no_order_before_confirmation(self):
        self.preview()
        self.assertEqual(self.fake.submissions, [])

    def test_confirmation_once_and_fill(self):
        p = self.preview()
        result = self.e.confirm({"id":p["id"],"confirmation":"CONFIRM_ORDER"})
        self.assertEqual(len(self.fake.submissions), 1)
        self.assertEqual(self.e.status()["orders"][0]["state"], "filled")
        self.assertTrue(result["id"].isalnum())
        with self.assertRaises(app.Problem):
            self.e.confirm({"id":p["id"],"confirmation":"CONFIRM_ORDER"})

    def test_expired_and_reconnected_preview(self):
        p = self.preview();self.e.proposals[p["id"]]["created"] -= 31
        with self.assertRaises(app.Problem): self.e.confirm({"id":p["id"],"confirmation":"CONFIRM_ORDER"})
        p = self.preview();self.e.environment = "live"
        with self.assertRaises(app.Problem): self.e.confirm({"id":p["id"],"confirmation":"CONFIRM_ORDER"})
        self.assertFalse(self.fake.submissions)

    def test_price_change_cannot_change_confirmed_order(self):
        p = self.preview();self.fake.price = "11000"
        with self.assertRaises(app.Problem): self.e.confirm({"id":p["id"],"confirmation":"CONFIRM_ORDER"})
        self.assertFalse(self.fake.submissions)

    def test_timeout_never_resubmits_and_recovers(self):
        self.fake.fail_submit, self.fake.not_found = True, True
        p = self.preview();self.e.confirm({"id":p["id"],"confirmation":"CONFIRM_ORDER"})
        self.assertEqual(self.e.status()["orders"][0]["state"], "unknown")
        with self.assertRaises(app.Problem): self.preview()
        self.fake.not_found = False;self.e.reconcile()
        self.assertEqual(self.e.status()["orders"][0]["state"], "filled")
        self.assertEqual(len(self.fake.submissions), 1)

    def test_exchange_rejection_is_not_fill(self):
        self.fake.reject = True
        p = self.preview();self.e.confirm({"id":p["id"],"confirmation":"CONFIRM_ORDER"})
        self.assertEqual(self.e.status()["orders"][0]["state"], "failed")

    def test_swap_quantity_is_contracts_and_nominal_not_margin(self):
        p = self.e.preview({"inst":"BTC-USDT-SWAP","side":"buy","amount":"200"})
        self.assertEqual(p["body"]["sz"], "1")
        self.assertEqual(p["body"]["tdMode"], "isolated")
        self.assertEqual(p["multiplier"], "0.01")

    def test_swap_short_and_reduce_only(self):
        p = self.e.preview({"inst":"BTC-USDT-SWAP","side":"sell","amount":"200"})
        self.e.confirm({"id":p["id"],"confirmation":"CONFIRM_ORDER"})
        with self.assertRaises(app.Problem): self.e.preview({"inst":"BTC-USDT-SWAP","side":"buy","amount":"150"})
        p = self.e.preview({"inst":"BTC-USDT-SWAP","side":"buy","amount":"150","reduce":True})
        self.assertTrue(p["body"]["reduceOnly"])

    def test_leverage_and_position_mode_enforced(self):
        self.fake.leverage = "10"
        with self.assertRaises(app.Problem): self.e.preview({"inst":"BTC-USDT-SWAP","side":"buy","amount":"200"})
        self.fake.leverage = "2";self.fake.config["posMode"] = "long_short_mode"
        with self.assertRaises(app.Problem): self.e.preview({"inst":"BTC-USDT-SWAP","side":"buy","amount":"200"})

    def test_spot_cannot_sell_unowned_asset(self):
        with self.assertRaises(app.Problem): self.e.preview({"inst":"BTC-USDT","side":"sell","amount":"100"})

    def test_size_minimums_and_nonfinite_inputs(self):
        for bad in ["NaN", "Infinity", "-1", "0", "junk", None]:
            with self.assertRaises(app.Problem): self.e.preview({"inst":"BTC-USDT","side":"buy","amount":bad})
        with self.assertRaises(app.Problem): self.e.preview({"inst":"BTC-USDT","side":"buy","amount":"0.001"})

    def test_order_daily_and_position_caps(self):
        with self.assertRaises(app.Problem): self.e.preview({"inst":"BTC-USDT","side":"buy","amount":"2000"})
        self.fake.details.append({"ccy":"BTC","cashBal":"0.2","availBal":"0.2"})
        with self.assertRaises(app.Problem): self.preview()
        self.fake.details.pop()
        self.e.save_limits({"order":"100","daily":"100","position":"2000","leverage":"3","slippage":"0.2"})
        p = self.preview();self.e.confirm({"id":p["id"],"confirmation":"CONFIRM_ORDER"})
        with self.assertRaises(app.Problem): self.preview()

    def test_auto_is_explicit_and_restart_disabled(self):
        self.strategy();self.e.auto_tick();self.assertFalse(self.fake.submissions)
        with self.assertRaises(app.Problem): self.e.toggle_auto({"enabled":True})
        self.e.environment = "live"
        with self.assertRaises(app.Problem): self.e.toggle_auto({"enabled":True,"confirmation":"ENABLE_AUTO","environment":"live"})
        self.enable();self.assertTrue(self.e.enabled)
        other = app.Engine(self.tmp.name, self.fake)
        self.assertFalse(other.enabled);other.store.db.close()

    def test_auto_long_entry_and_exit_track_only_filled_qty(self):
        self.strategy();self.enable();self.cycle()
        inv = Decimal(self.e.strategy()["inventory"])
        self.assertGreater(inv, 0)
        self.e.auto_tick();self.assertEqual(len(self.fake.submissions), 1)
        self.e.research.rating = 'Sell';self.cycle(force=True)
        self.assertEqual(len(self.fake.submissions), 2)
        self.assertEqual(Decimal(self.e.strategy()["inventory"]), 0)

    def test_auto_partial_fill_is_applied_once(self):
        self.fake.fill_ratio = Decimal("0.5")
        self.strategy();self.enable();self.cycle()
        inv = Decimal(self.e.strategy()["inventory"])
        self.assertEqual(inv, Decimal(self.fake.submissions[0]["sz"])/2)
        self.e.reconcile();self.assertEqual(Decimal(self.e.strategy()["inventory"]),inv)

    def test_spot_fee_and_untradeable_dust(self):
        self.fake.base_fee_rate = Decimal("0.001")
        self.strategy();self.enable();self.cycle()
        quantity = Decimal(self.fake.submissions[0]["sz"])
        self.assertEqual(Decimal(self.e.strategy()["inventory"]),quantity*Decimal("0.999"))
        self.e.research.rating = 'Sell';self.cycle(force=True)
        self.assertEqual(Decimal(self.e.strategy()["inventory"]),0)
        self.assertGreater(Decimal(self.e.strategy()["dust"]),0)
        self.assertLess(Decimal(self.e.strategy()["dust"]),Decimal(SPOT["minSz"]))

    def test_manual_cannot_use_auto_symbol(self):
        self.strategy();self.enable()
        with self.assertRaises(app.Problem): self.preview()
        self.cycle();self.e.toggle_auto({"enabled":False})
        with self.assertRaises(app.Problem): self.preview()
        with self.assertRaises(app.Problem): self.strategy()

    def test_existing_position_cannot_be_adopted(self):
        self.strategy();self.fake.details.append({"ccy":"BTC","cashBal":"1","availBal":"1"})
        with self.assertRaises(app.Problem): self.enable()

    def test_auto_review_cannot_enable_changed_strategy(self):
        self.strategy();review = self.e.auto_review()
        self.e.save_strategy({"inst":"BTC-USDT","amount":"300","interval":"60"})
        with self.assertRaises(app.Problem):
            self.e.toggle_auto({"enabled":True,"id":review["id"],"confirmation":"ENABLE_AUTO","environment":"demo"})
        self.assertFalse(self.e.enabled)

    def test_auto_exit_is_separate_confirmed_order(self):
        self.strategy();self.enable();self.cycle();self.e.toggle_auto({"enabled":False})
        p = self.e.exit_strategy({"preview":True,"confirmation":"EXIT_STRATEGY"})
        self.assertEqual(len(self.fake.submissions),1)
        self.e.confirm_exit({"id":p["id"],"confirmation":"CONFIRM_ORDER"})
        self.assertEqual(Decimal(self.e.strategy()["inventory"]),0)

    def test_auto_disable_checked_after_build(self):
        self.strategy();self.enable()
        p = self.e.build("BTC-USDT","buy","100",source="auto")
        original = self.e.build
        def interrupted(*args, **kwargs):
            result = original(*args, **kwargs);self.e.enabled = False;return result
        with patch.object(self.e, "build", interrupted):
            with self.assertRaises(app.Problem): self.e.submit(p,"auto")
        self.assertFalse(self.fake.submissions)

    def test_account_and_environment_records_are_isolated(self):
        p = self.preview();self.e.confirm({"id":p["id"],"confirmation":"CONFIRM_ORDER"})
        self.e.account = "other-account"
        self.assertFalse(self.e.status()["orders"])
        self.assertFalse(self.e.limits())

    def test_unlisted_instruments_rejected(self):
        with self.assertRaises(app.Problem): self.e.preview({"inst":"XAUT-USDT-SWAP","side":"buy","amount":"100"})

    def test_disconnect_does_not_trade(self):
        self.strategy();self.enable();self.e.disconnect()
        self.assertFalse(self.e.enabled);self.assertFalse(self.e.connected);self.assertFalse(self.fake.submissions)

    def test_unconnected_market_uses_live_public_data(self):
        self.e.connected = False
        self.fake.environment = "live"
        with patch("app.OKX",return_value=self.fake) as factory:
            result = self.e.market("BTC-USDT")
            factory.assert_called_once_with("global", "live")
        self.assertEqual(result["environment"],"live")


class SigningTests(unittest.TestCase):
    def test_signature_and_demo_environment(self):
        c = app.OKX("global","demo","key-example","secret-example","passphrase-example")
        captured = {}
        def fake(url, method, headers, body):
            captured.update(url=url,method=method,headers=headers,body=body);return {"code":"0","data":[]}
        with patch("app.request_json", fake):
            c.call("/api/v5/account/balance", {"ccy":"BTC"}, private=True)
        h = captured["headers"]
        text = h["OK-ACCESS-TIMESTAMP"] + "GET/api/v5/account/balance?ccy=BTC"
        expected = app.base64.b64encode(app.hmac.new(b"secret-example",text.encode(),app.hashlib.sha256).digest()).decode()
        self.assertEqual(h["OK-ACCESS-SIGN"], expected)
        self.assertEqual(h["x-simulated-trading"],"1")
        self.assertNotIn("secret-example",captured["url"])

    def test_stale_ticker_rejected(self):
        c = app.OKX()
        with patch.object(c,"call",return_value=[{"ts":"1","bidPx":"100","askPx":"101"}]):
            with self.assertRaises(app.Problem): c.ticker("BTC-USDT")


if __name__ == "__main__":
    unittest.main(verbosity=2)
