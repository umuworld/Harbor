#!/usr/bin/env python3
"""Harbor Trader — loopback-only, standard-library desktop trading workbench."""
import argparse
import base64
import fcntl
import hashlib
import hmac
import json
import math
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_DOWN, ROUND_UP
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

if __name__ == "__main__":
    # Prevent helper modules (`from app import Problem/OKX/...`) from importing a duplicate `app` module.
    sys.modules.setdefault("app", sys.modules[__name__])

from ta_bridge import Research, execution_direction
from symbols import Symbols
from market_data import MarketData, VERSION
from rag_store import RAGStore
from keychain_store import KeychainStore

ROOT = Path(__file__).resolve().parent
DOMAINS = {"global": "https://www.okx.com", "eea": "https://eea.okx.com", "us": "https://us.okx.com"}
TERMINAL = {"filled", "canceled", "mmp_canceled"}
CHART_PERIODS = {"1m": 60, "5m": 300, "15m": 900, "1H": 3600, "4H": 14400, "1Dutc": 86400, "3Dutc": 259200,
                 "1Wutc": 604800, "1Mutc": 2678400}


class Problem(Exception):
    pass


def dec(value):
    try:
        d = Decimal(str(value))
        if not d.is_finite():
            raise ValueError()
        return d
    except (InvalidOperation, ValueError, TypeError):
        raise Problem("数值必须是有效的有限数字")


def positive(value):
    d = dec(value)
    if d <= 0:
        raise Problem("金额、数量及限制必须大于 0")
    return d


def fmt(value):
    return format(dec(value), "f")


def step(value, increment, up=False):
    return (dec(value) / positive(increment)).to_integral_value(rounding=ROUND_UP if up else ROUND_DOWN) * dec(increment)


def utcday():
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def chart_period(inst, period):
    if not isinstance(period, str) or period not in CHART_PERIODS:
        raise Problem("请选择一分钟、五分钟、十五分钟、一小时、四小时、一日、三日、一周或一月")
    if not isinstance(inst, str) or not re.fullmatch(r"[A-Z0-9]{1,20}-USDT(?:-SWAP)?", inst):
        raise Problem("无效的行情产品")
    return CHART_PERIODS[period]


def chart_timestamp(value):
    # Keep timestamps exact across the JSON/JavaScript boundary and reject query fragments.
    if isinstance(value, bool) or not isinstance(value, (str, int)):
        raise Problem("K 线时间必须是有效的毫秒时间戳")
    text = str(value)
    if not re.fullmatch(r"[0-9]{1,16}", text) or not 0 < int(text) <= 8640000000000000:
        raise Problem("K 线时间必须是有效的毫秒时间戳")
    return int(text)


def chart_candles(raw):
    if not isinstance(raw, list):
        raise Problem("K 线数据格式异常")
    candles = []
    for row in raw:
        if not isinstance(row, (list, tuple)) or len(row) < 9:
            raise Problem("K 线数据格式异常")
        values = [float(positive(row[i])) for i in (1, 2, 3, 4)]
        volume = float(dec(row[5]))
        if (not all(math.isfinite(value) for value in values) or not math.isfinite(volume)
                or volume < 0 or values[1] < max(values) or values[2] > min(values)
                or row[8] not in ("0", "1")):
            raise Problem("K 线数据格式异常")
        candles.append(dict(t=chart_timestamp(row[0]), open=values[0], high=values[1],
                            low=values[2], close=values[3], volume=volume, confirmed=row[8] == "1"))
    return sorted({c["t"]: c for c in candles}.values(), key=lambda c: c["t"])


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise Problem("接口发生跳转，已停止请求；请检查站点设置")


def request_json(url, method="GET", headers=None, body=None, timeout=15):
    req = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=timeout) as response:
            return json.loads(response.read(4_000_000))
    except urllib.error.HTTPError as e:
        raise Problem("接口 HTTP %s；请检查权限、站点和网络" % e.code)
    except (urllib.error.URLError, TimeoutError, OSError):
        raise Problem("接口连接失败或超时；请检查网络。已提交订单的状态需要核对")
    except (ValueError, KeyError):
        raise Problem("接口返回的数据无法解析")


class OKX:
    def __init__(self, region="global", environment="demo", key="", secret="", passphrase=""):
        if region not in DOMAINS or environment not in ("demo", "live"):
            raise Problem("请选择有效站点和交易环境")
        self.base, self.environment = DOMAINS[region], environment
        self.key, self.secret, self.passphrase = key, secret, passphrase
        self.offset = 0

    def call(self, path, params=None, body=None, private=False):
        method = "POST" if body is not None else "GET"
        query = path + (("?" + urllib.parse.urlencode(params)) if params else "")
        payload = json.dumps(body, separators=(",", ":")) if body is not None else ""
        headers = {"Content-Type": "application/json", "User-Agent": "HarborTrader/0.1"}
        if self.environment == "demo":
            headers["x-simulated-trading"] = "1"
        if private:
            if not self.key or not self.secret or not self.passphrase:
                raise Problem("请先连接 OKX 账户")
            timestamp = datetime.fromtimestamp(time.time() + self.offset, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            signature = base64.b64encode(hmac.new(self.secret.encode(), (timestamp + method + query + payload).encode(), hashlib.sha256).digest()).decode()
            headers.update({"OK-ACCESS-KEY": self.key, "OK-ACCESS-SIGN": signature,
                            "OK-ACCESS-TIMESTAMP": timestamp, "OK-ACCESS-PASSPHRASE": self.passphrase})
            if body is not None:
                headers["expTime"] = str(int((time.time() + self.offset + 8) * 1000))
        data = request_json(self.base + query, method, headers, payload.encode() if payload else None)
        if data.get("code") != "0":
            # Never expose raw upstream messages containing request details or keys.
            raise Problem("OKX 拒绝请求（代码 %s）；请在 OKX 核对权限、余额和账户模式" % str(data.get("code", "unknown"))[:16])
        return data.get("data", [])

    def sync(self):
        start = time.time()
        data = self.call("/api/v5/public/time")
        self.offset = int(data[0]["ts"]) / 1000 - (start + time.time()) / 2

    def ticker(self, inst):
        rows = self.call("/api/v5/market/ticker", {"instId": inst})
        if not rows:
            raise Problem("该产品暂无行情")
        t = rows[0]
        age = abs((time.time() + self.offset) * 1000 - int(t["ts"]))
        if age > 20000:
            raise Problem("行情超过 20 秒，停止使用过期价格")
        positive(t["bidPx"])
        positive(t["askPx"])
        return t


class Store:
    def __init__(self, path):
        self.db = sqlite3.connect(str(path), check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS orders (
          id TEXT PRIMARY KEY, account TEXT, created REAL, day TEXT, source TEXT,
          inst TEXT, side TEXT, notional TEXT, state TEXT, body TEXT, remote TEXT DEFAULT '{}', error TEXT DEFAULT '',
          applied INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, created REAL, message TEXT);
        """)
        self.db.commit()

    def get(self, key, default=None):
        row = self.db.execute("SELECT value FROM kv WHERE key=?", (key,)).fetchone()
        return json.loads(row[0]) if row else default

    def put(self, key, value):
        self.db.execute("INSERT OR REPLACE INTO kv VALUES (?,?)", (key, json.dumps(value)))
        self.db.commit()

    def log(self, message):
        self.db.execute("INSERT INTO events(created,message) VALUES (?,?)", (time.time(), message))
        self.db.commit()


class Engine:
    def __init__(self, data_dir, client=None, keychain=None):
        data_dir = Path(data_dir)
        data_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.store = Store(data_dir / "harbor.sqlite3")
        os.chmod(data_dir / "harbor.sqlite3", 0o600)
        self.lock = threading.RLock()
        self.client = client or OKX()
        self.connected, self.account = False, ""
        self.region, self.environment = "global", "demo"
        self.account_config = {}
        self.enabled, self.auto_error, self.auto_last = False, "", 0
        self.proposals = {}
        self.ai = None
        self.data_sources = {}
        self.rag = RAGStore(data_dir)
        self.keychain = keychain if keychain is not None else KeychainStore(data_dir)
        self.research = Research(data_dir, on_complete=self._on_research_complete)
        self.symbols = Symbols()
        self.market_data = MarketData(self)
        self.stop = threading.Event()
        self.store.log("本地程序启动；自动交易保持关闭")
        self._restore_keychain_research()

    def _restore_keychain_research(self):
        """Restore research-only settings saved in macOS Keychain (never OKX broker keys)."""
        saved = self.keychain.load()
        if not saved:
            return
        restored = []
        if isinstance(saved.get("ai"), dict):
            try:
                ai_cfg = dict(saved["ai"])
                ai_cfg.pop("remember", None)
                self.set_ai(ai_cfg)
                restored.append("模型")
            except Exception:
                pass
        if isinstance(saved.get("data_sources"), dict):
            try:
                ds_cfg = dict(saved["data_sources"])
                ds_cfg.pop("remember", None)
                self.set_data_sources(ds_cfg)
                if self.data_sources:
                    restored.append("外部数据源")
            except Exception:
                pass
        if isinstance(saved.get("rag_embedding"), dict):
            try:
                emb_cfg = dict(saved["rag_embedding"])
                emb_cfg.pop("remember", None)
                self.rag.configure_embedding(emb_cfg)
                restored.append("RAG 向量")
            except Exception:
                pass
        if restored:
            self.store.log("已从 Mac 钥匙串自动恢复：" + "、".join(restored))

    def _on_research_complete(self, job):
        try:
            self.rag.ingest_research_job(job)
        except Exception:
            pass

    def _rag_context_for(self, symbol, query_text, top_k=4):
        try:
            if self.rag.status()["chunks"] <= 0:
                return None
            found = self.rag.search(query_text, top_k=top_k, symbol=symbol)
            return found if found.get("hits") else None
        except Exception:
            return None

    def sync_rag_history(self):
        result = self.rag.sync_research_history(self.research.root)
        # Also sync TradingAgents shared decision memory log when present.
        mem_file = self.research.memory_path
        if mem_file.is_file():
            try:
                content = mem_file.read_text(encoding="utf-8").strip()
                if content:
                    from rag_store import chunk_markdown
                    chunks = chunk_markdown(content, default_section="TradingAgents 决策记忆与反思")
                    if chunks:
                        res = self.rag._upsert_chunks(
                            title="TradingAgents 历史决策记忆与反思日志",
                            source_type="briefing",
                            chunks=chunks,
                            symbol="",
                            market="all",
                            filename="trading_memory.md",
                            external_id="tradingagents:shared-memory",
                        )
                        if res["skipped"]:
                            result["skipped"] += 1
                        else:
                            result["added"] += 1
                        result["status"] = self.rag.status()
            except Exception:
                pass
        return result

    def configure_rag_embedding(self, data):
        payload = dict(data)
        remember = payload.pop("remember", None)
        if payload.get("reuseModelKey") is True:
            if not self.ai or not self.ai.get("key"):
                raise Problem("尚未配置 TradingAgents 模型密钥，无法复用；请先在模型设置保存或单独填写密钥")
            payload["key"] = self.ai["key"]
        try:
            status = self.rag.configure_embedding(payload)
        except ValueError as exc:
            raise Problem(str(exc))
        if payload.get("clear") is True:
            self.keychain.clear_section("rag_embedding")
        elif remember is True:
            cfg = getattr(self.rag, "_embedding_cfg", None)
            if isinstance(cfg, dict) and cfg:
                self.keychain.save_section("rag_embedding", cfg)
        elif remember is False:
            self.keychain.clear_section("rag_embedding")
        return status

    def limits(self):
        return self.store.get("limits:" + self.account, {})

    def strategy(self):
        return self.store.get("strategy:" + self.account, {})

    def require_connection(self):
        if not self.connected:
            raise Problem("请先在账户设置连接 OKX")

    def connect(self, data):
        if self.enabled:
            raise Problem("请先关闭自动交易，再更换连接")
        client = OKX(data.get("region"), data.get("environment"), data.get("key", "").strip(), data.get("secret", "").strip(), data.get("passphrase", ""))
        client.sync()
        config = client.call("/api/v5/account/config", private=True)[0]
        uid = config.get("uid")
        if not uid:
            raise Problem("未能确认账户标识，连接已停止")
        perms = set(config.get("perm", "").split(","))
        if "withdraw" in perms:
            raise Problem("请使用没有提币权限的 API 密钥")
        self.client = client
        self.account = hashlib.sha256((client.base + ":" + client.environment + ":" + uid).encode()).hexdigest()[:24]
        self.region, self.environment = data["region"], data["environment"]
        self.account_config = config
        self.connected, self.enabled = True, False
        self.proposals.clear()
        self.reconcile()
        self.store.log("已连接 OKX %s；自动交易关闭" % ("实盘" if self.environment == "live" else "模拟盘"))
        return {"connected": True}

    def disconnect(self):
        self.research.close()
        self.enabled, self.connected = False, False
        self.account, self.account_config, self.ai = "", {}, None
        self.data_sources = {}
        self.rag.clear_embedding()
        self.client = OKX(self.region, self.environment)
        self.proposals.clear()
        self.store.log("账户已断开；内存中的密钥已清除，平台订单和持仓未改变")
        return {}

    def instruments(self, kind):
        if kind not in ("SPOT", "SWAP"):
            raise Problem("第一版支持 USDT 现货与线性永续合约")
        path = "/api/v5/account/instruments" if self.connected else "/api/v5/public/instruments"
        client = self.client if self.connected else OKX(self.region, "live")
        rows = client.call(path, {"instType": kind}, private=self.connected)
        return [r for r in rows if r.get("state") == "live" and
                ((kind == "SPOT" and r.get("quoteCcy") == "USDT") or
                 (kind == "SWAP" and r.get("settleCcy") == "USDT" and r.get("ctType") == "linear"))]

    def instrument(self, inst):
        kind = "SWAP" if inst.endswith("-SWAP") else "SPOT"
        row = next((r for r in self.instruments(kind) if r["instId"] == inst), None)
        if row is None:
            raise Problem("此产品不在当前账户可交易清单内")
        if kind == "SWAP" and row.get("ctValCcy") != inst.split("-")[0]:
            raise Problem("此合约面值币种暂不支持，未提交订单")
        return row

    def portfolio(self):
        self.require_connection()
        balance = self.client.call("/api/v5/account/balance", private=True)
        positions = self.client.call("/api/v5/account/positions", private=True)
        return {"balance": balance, "positions": positions}

    def market(self, inst, period="1H"):
        duration = chart_period(inst, period)
        client = self.client if self.connected else OKX(self.region, "live")
        # Independent public reads overlap; execution price validation is unchanged.
        with ThreadPoolExecutor(max_workers=2) as pool:
            quote = pool.submit(client.ticker, inst)
            series = pool.submit(client.call, "/api/v5/market/candles",
                                 {"instId": inst, "bar": period, "limit": "300"})
            t, raw = quote.result(), series.result()
        candles = chart_candles(raw)
        if not candles:
            raise Problem("此产品暂无该周期 K 线")
        if (time.time() + client.offset) * 1000 - candles[-1]["t"] > (duration * 2 + 120) * 1000:
            raise Problem("K 线已过期，请稍后刷新")
        return {"instId": inst, "environment": client.environment, "ticker": t, "candles": candles,
                "period": period, "timezone": "UTC", "bar": str(candles[-1]["t"])}

    def market_history(self, inst, period="1H", before=None):
        chart_period(inst, period)
        cursor = chart_timestamp(before)
        client = self.client if self.connected else OKX(self.region, "live")
        # OKX calls its earlier-than cursor "after". One public request per UI page.
        raw = client.call("/api/v5/market/history-candles",
                          {"instId": inst, "bar": period, "after": str(cursor), "limit": "300"})
        candles = [c for c in chart_candles(raw) if c["t"] < cursor]
        return {"instId": inst, "environment": client.environment, "period": period,
                "candles": candles, "hasMore": bool(candles)}

    def save_limits(self, data):
        self.require_connection()
        if self.enabled:
            raise Problem("修改限制前请关闭自动交易")
        values = {k: fmt(positive(data.get(k))) for k in ("order", "daily", "position", "leverage", "slippage")}
        if dec(values["order"]) > dec(values["daily"]) or dec(values["order"]) > dec(values["position"]):
            raise Problem("单笔上限不能超过日累计上限或单品种持仓上限")
        if dec(values["slippage"]) > 1 or not 1 <= dec(values["leverage"]) <= 20:
            raise Problem("第一版允许价格偏差上限 1%，杠杆上限 20 倍")
        self.store.put("limits:" + self.account, values)
        self.proposals.clear()
        self.store.log("已更新当前账户交易限制")
        return values

    def unsettled(self):
        return self.store.db.execute("SELECT * FROM orders WHERE account=? AND state IN ('submitting','unknown','live','partially_filled','accepted')", (self.account,)).fetchall()

    def build(self, inst, side, amount, reduce=False, source="manual", exact_qty=None):
        self.require_connection()
        limits = self.limits()
        if not limits:
            raise Problem("请先填写并保存交易限制")
        if "trade" not in self.account_config.get("perm", ""):
            raise Problem("当前密钥未确认具备交易权限")
        if side not in ("buy", "sell"):
            raise Problem("请选择买入或卖出")
        if self.unsettled():
            raise Problem("有订单仍在成交或核对状态，请先刷新记录；不会重复下单")
        strategy = self.strategy()
        if source == "manual" and strategy.get("inst") == inst and (self.enabled or dec(strategy.get("inventory", "0")) > 0):
            raise Problem("该品种由自动策略管理。请先停用策略；仍有策略持仓时请使用自动区的确认退出功能")
        instrument = self.instrument(inst)
        swap = instrument["instType"] == "SWAP"
        multiplier = positive(instrument["ctVal"]) if swap else Decimal(1)
        t = self.client.ticker(inst)
        bid, ask = positive(t["bidPx"]), positive(t["askPx"])
        if bid > ask:
            raise Problem("盘口价格异常")
        tolerance = positive(limits["slippage"]) / 100
        # IOC limit protects the maximum execution price without leaving resting orders.
        px = step(ask * (1 + tolerance), instrument["tickSz"]) if side == "buy" else step(bid * (1 - tolerance), instrument["tickSz"], up=True)
        positive(px)
        qty = step(positive(exact_qty) if exact_qty is not None else positive(amount) / (px * multiplier), instrument["lotSz"])
        if qty < positive(instrument["minSz"]):
            raise Problem("金额低于此产品最小下单数量")
        notional = qty * multiplier * px
        if notional > positive(limits["order"]):
            raise Problem("超过单笔名义金额上限（合约按总敞口计算，不是保证金）")
        used = sum((dec(r[0]) for r in self.store.db.execute("SELECT notional FROM orders WHERE account=? AND day=? AND state != 'failed'", (self.account, utcday()))), Decimal(0))
        if used + notional > positive(limits["daily"]):
            raise Problem("超过当日累计委托金额上限（UTC 计日，买卖均计入）")
        portfolio = self.portfolio()
        body = {"instId": inst, "tdMode": "isolated" if swap else "cash", "side": side, "ordType": "ioc", "sz": fmt(qty), "px": fmt(px)}
        position_value = Decimal(0)
        if swap:
            config = self.client.call("/api/v5/account/config", private=True)[0]
            if config.get("posMode") != "net_mode":
                raise Problem("第一版合约要求 OKX 单向持仓模式；请在 OKX 手动设置，程序不会代改")
            leverages = self.client.call("/api/v5/account/leverage-info", {"instId": inst, "mgnMode": "isolated"}, private=True)
            if not leverages or any(positive(r["lever"]) > positive(limits["leverage"]) for r in leverages):
                raise Problem("OKX 当前逐仓杠杆高于你的上限；请在 OKX 调整后重试")
            positions = [r for r in portfolio["positions"] if r["instId"] == inst and dec(r.get("pos") or "0") != 0]
            if any(r.get("mgnMode") != "isolated" for r in positions):
                raise Problem("该品种已有全仓仓位，第一版只管理逐仓仓位")
            net = sum((dec(r["pos"]) for r in positions), Decimal(0))
            delta = qty if side == "buy" else -qty
            if reduce:
                if net == 0 or net * delta >= 0 or qty > abs(net):
                    raise Problem("只减仓数量或方向与当前持仓不符")
                body["reduceOnly"] = True
            elif net * delta < 0:
                raise Problem("反向订单请勾选只减仓；第一版不允许一笔订单反手")
            position_value = abs(net + delta) * multiplier * px
        else:
            details = portfolio["balance"][0].get("details", []) if portfolio["balance"] else []
            base = next((r for r in details if r["ccy"] == instrument["baseCcy"]), {})
            owned, available = dec(base.get("cashBal") or "0"), dec(base.get("availBal") or "0")
            if side == "sell" and qty > available:
                raise Problem("现货可用余额不足，不能卖空")
            position_value = (owned + (qty if side == "buy" else -qty)) * px
        reducing = reduce if swap else side == "sell"
        if not reducing and position_value > positive(limits["position"]):
            raise Problem("此订单将超过该品种持仓上限（包含平台已有持仓）")
        return {"body": body, "notional": fmt(notional), "source": source, "created": time.time(),
                "account": self.account, "environment": self.environment, "reference": t["last"],
                "multiplier": fmt(multiplier), "baseCcy": instrument.get("baseCcy") or inst.split("-")[0],
                "minSz": instrument["minSz"], "lotSz": instrument["lotSz"]}

    def preview(self, data):
        research_id = data.get("research_id")
        if research_id:
            job = self.research.get(research_id)
            if job.get("source") in ("briefing", "symbol", "chat") :
                raise Problem("每日资讯仅供阅读，不能绑定为交易决策")
            if (job["status"] != "complete" or job["inst"] != data.get("inst") or job["account"] != self.account
                    or job["environment"] != self.environment or time.time() - job["finished"] > 900):
                raise Problem("报告与当前账户、产品或环境不符，或超过 15 分钟，请重新分析")
            expected = "buy" if job["rating"] in ("Buy", "Overweight") else "sell" if job["rating"] in ("Sell", "Underweight") else None
            if not expected or expected != data.get("side"):
                raise Problem("该报告没有对应方向的交易建议")
            if expected == "sell" and job["inst"].endswith("-SWAP") and data.get("reduce") is not True:
                raise Problem("原版卖出评级表示减持或退出，合约必须勾选只减仓")
        proposal = self.build(str(data.get("inst", "")), data.get("side"), data.get("amount"), data.get("reduce") is True)
        if research_id:
            proposal["research_id"] = research_id
            proposal["rating"] = job["rating"]
        self.proposals = {k: v for k, v in self.proposals.items() if time.time() - v["created"] <= 30}
        pid = secrets.token_urlsafe(24)
        self.proposals[pid] = proposal
        return dict(proposal, id=pid, expires=proposal["created"] + 30)

    def submit(self, proposal, source):
        if proposal["account"] != self.account or proposal["environment"] != self.environment:
            raise Problem("账户或环境已改变，请重新生成订单")
        if time.time() - proposal["created"] > 30:
            raise Problem("订单预览已过期，请重新生成")
        if source == "auto" and not self.enabled:
            raise Problem("自动交易未启用")
        body = proposal["body"]
        # Recheck every constraint, but never replace the user-confirmed price or quantity.
        checked = self.build(body["instId"], body["side"], proposal["notional"], body.get("reduceOnly", False), source,
                             exact_qty=body["sz"])
        current_px = dec(checked["body"]["px"])
        old_px = dec(body["px"])
        if checked["body"]["sz"] != body["sz"]:
            raise Problem("产品数量精度已变化，请重新生成订单")
        if abs(current_px / old_px - 1) > positive(self.limits()["slippage"]) / 100:
            raise Problem("价格变化超过限制，请重新生成订单")
        # Use the larger valuation for shared daily/order/position accounting.
        reserved = max(dec(proposal["notional"]), dec(checked["notional"]))
        if reserved > positive(self.limits()["order"]):
            raise Problem("重新估值超过单笔上限，请重新生成订单")
        used = sum((dec(r[0]) for r in self.store.db.execute("SELECT notional FROM orders WHERE account=? AND day=? AND state != 'failed'", (self.account, utcday()))), Decimal(0))
        if used + reserved > positive(self.limits()["daily"]):
            raise Problem("重新估值超过日累计额度")
        if source == "auto" and not self.enabled:
            raise Problem("自动交易已关闭，未提交订单")
        oid = "hb" + secrets.token_hex(14)
        body = dict(body, clOrdId=oid)
        db = self.store.db
        db.execute("INSERT INTO orders(id,account,created,day,source,inst,side,notional,state,body) VALUES (?,?,?,?,?,?,?,?,?,?)",
                   (oid, self.account, time.time(), utcday(), source, body["instId"], body["side"], fmt(reserved), "submitting", json.dumps(dict(proposal, body=body))))
        db.commit()  # durable intent BEFORE the network call; never blindly retry
        try:
            rows = self.client.call("/api/v5/trade/order", body=body, private=True)
            if not rows or rows[0].get("sCode") != "0":
                code = str(rows[0].get("sCode", "unknown")) if rows else "unknown"
                db.execute("UPDATE orders SET state='failed',error=? WHERE id=?", ("OKX 拒绝订单：" + code[:16], oid))
            else:
                db.execute("UPDATE orders SET state='accepted',remote=? WHERE id=?", (json.dumps(rows[0]), oid))
        except Exception:
            db.execute("UPDATE orders SET state='unknown',error=? WHERE id=?", ("提交结果不明；禁止重发，等待订单查询核对", oid))
            self.enabled = False
        db.commit()
        self.store.log("%s订单已登记：%s；请以成交记录为准" % ("自动" if source == "auto" else "确认", body["instId"]))
        self.reconcile()
        return {"id": oid}

    def confirm(self, data):
        if data.get("confirmation") != "CONFIRM_ORDER":
            raise Problem("缺少本笔订单确认")
        proposal = self.proposals.pop(data.get("id"), None)
        if not proposal:
            raise Problem("此订单已确认或失效，请重新生成")
        if proposal["source"] != "manual":
            raise Problem("请使用策略退出确认入口")
        return self.submit(proposal, "manual")

    def reconcile(self):
        if not self.connected:
            return
        for row in self.unsettled():
            try:
                rows = self.client.call("/api/v5/trade/order", {"instId": row["inst"], "clOrdId": row["id"]}, private=True)
                if not rows:
                    continue
                remote = rows[0]
                state = remote.get("state", "unknown")
                if state not in TERMINAL | {"live", "partially_filled"}:
                    state = "unknown"
                if state in TERMINAL and not row["applied"] and row["source"] in ("auto", "auto_exit"):
                    strategy = self.strategy()
                    if strategy.get("inst") != row["inst"]:
                        raise Problem("策略记录不一致")
                    filled = dec(remote.get("accFillSz") or "0")
                    signed = filled if row["side"] == "buy" else -filled
                    proposal = json.loads(row["body"])
                    if remote.get("feeCcy") == proposal.get("baseCcy") and not row["inst"].endswith("-SWAP"):
                        signed += dec(remote.get("fee") or "0")
                    inventory = max(Decimal(0), dec(strategy.get("inventory", "0")) + signed)
                    if inventory and "minSz" in proposal and step(inventory, proposal["lotSz"]) < dec(proposal["minSz"]):
                        strategy["dust"] = fmt(dec(strategy.get("dust", "0")) + inventory)
                        inventory = Decimal(0)
                    strategy["inventory"] = fmt(inventory)
                    if row["side"] == "buy" and filled > 0:
                        strategy["entry"] = remote.get("avgPx") or proposal["body"]["px"]
                    # Inventory and order-applied marker commit atomically.
                    self.store.db.execute("INSERT OR REPLACE INTO kv VALUES (?,?)", ("strategy:" + self.account, json.dumps(strategy)))
                self.store.db.execute("UPDATE orders SET state=?,remote=?,applied=? WHERE id=?", (state, json.dumps(remote), 1 if state in TERMINAL else 0, row["id"]))
                self.store.db.commit()
            except Exception:
                self.store.db.rollback()
                # Never infer cancellation from timeouts or an order-not-found response.
                if row["state"] in ("submitting", "unknown"):
                    self.enabled = False
                    self.auto_error = "存在提交结果不明的订单；请保持连接等待核对，并在 OKX 检查"

    def cancel(self, data):
        self.require_connection()
        row = self.store.db.execute("SELECT * FROM orders WHERE id=? AND account=?", (data.get("id"), self.account)).fetchone()
        if not row or row["state"] in TERMINAL | {"failed"}:
            raise Problem("没有可撤销的本地订单")
        rows = self.client.call("/api/v5/trade/cancel-order", body={"instId": row["inst"], "clOrdId": row["id"]}, private=True)
        if not rows or rows[0].get("sCode") != "0":
            raise Problem("撤单未确认；请刷新成交记录")
        self.reconcile()
        return {}

    def save_strategy(self, data):
        self.require_connection()
        if self.enabled or self.unsettled():
            raise Problem("请先停用自动交易并核对未完成订单")
        old = self.strategy()
        if dec(old.get("inventory", "0")) > 0:
            raise Problem("策略仍持有资产，请先在自动区退出持仓")
        inst = str(data.get("inst", ""))
        self.instrument(inst)
        amount = positive(data.get("amount"))
        interval = int(positive(data.get("interval")))
        limits = self.limits()
        if not limits or amount > positive(limits["order"]):
            raise Problem("请先配置交易限制，策略金额不能超过单笔上限")
        if not 60 <= interval <= 10080:
            raise Problem("原版使用日线研究；自动分析间隔应为 60 至 10080 分钟")
        strategy = {"inst": inst, "amount": fmt(amount), "interval": interval, "inventory": "0", "entry": "0",
                    "kind": "tradingagents_original", "active_job": None, "last_job": None, "next_run": 0}
        self.store.put("strategy:" + self.account, strategy)
        self.store.log("已保存 TradingAgents 自动研究计划；仍未启用")
        return strategy

    def auto_review(self):
        self.require_connection()
        if any(j["status"] in ("queued", "running") for j in self.research.recent_briefings()):
            raise Problem("每日资讯仍在生成，请等待完成或取消后再启用自动交易")
        if not self.strategy() or not self.limits():
            raise Problem("请先保存策略和交易限制")
        review = {"source": "auto_enable", "account": self.account, "environment": self.environment,
                  "strategy": self.strategy(), "limits": self.limits(), "model_revision": (self.ai or {}).get("revision"), "created": time.time()}
        pid = secrets.token_urlsafe(24)
        self.proposals[pid] = review
        return dict(review, id=pid, expires=review["created"] + 120)

    def toggle_auto(self, data):
        if data.get("enabled") is not True:
            self.enabled = False
            active = self.strategy().get("active_job")
            if active:
                self.research.cancel(active)
            self.store.log("自动交易已关闭；平台挂单与持仓保留")
            return {"enabled": False}
        self.require_connection()
        if data.get("confirmation") != "ENABLE_AUTO" or data.get("environment") != self.environment:
            raise Problem("请在自动交易区确认环境并主动启用")
        if any(j["status"] in ("queued", "running") for j in self.research.recent_briefings()):
            raise Problem("每日资讯仍在生成，请等待完成或取消后再启用自动交易")
        strategy = self.strategy()
        if strategy.get("kind") != "tradingagents_original":
            raise Problem("请重新保存 TradingAgents 自动研究计划；旧版均线计划不能启用")
        if not self.ai or not self.research.health()["installed"]:
            raise Problem("请先配置 TradingAgents 底座的模型")
        if not strategy or not self.limits() or self.unsettled():
            raise Problem("请先保存策略、限制并核对所有订单")
        if self.environment == "live" and data.get("phrase") != "启用实盘自动交易":
            raise Problem("请填写实盘自动交易确认文字")
        review = self.proposals.pop(data.get("id"), None)
        if not review or review.get("source") != "auto_enable" or time.time() - review["created"] > 120:
            raise Problem("启用预览已过期，请重新确认自动交易")
        if review["account"] != self.account or review["environment"] != self.environment or review["strategy"] != self.strategy() or review["limits"] != self.limits() or review.get("model_revision") != self.ai.get("revision"):
            raise Problem("账户、策略或额度发生变化，请重新预览并启用")
        # If no tracked strategy holding, prohibit adopting existing holdings/positions.
        p = self.portfolio()
        if dec(strategy.get("inventory", "0")) == 0:
            inst = self.instrument(strategy["inst"])
            if inst["instType"] == "SWAP":
                occupied = any(r["instId"] == strategy["inst"] and dec(r.get("pos") or "0") != 0 for r in p["positions"])
            else:
                occupied = any(r["ccy"] == inst["baseCcy"] and dec(r.get("cashBal") or "0") >= positive(inst["minSz"]) for r in p["balance"][0].get("details", []))
            if occupied:
                raise Problem("自动策略要求该品种没有其他持仓；建议使用独立 OKX 子账户，避免混用")
        self.client.ticker(strategy["inst"])
        # A canceled/restarted run is never reused as authority for a new activation.
        strategy["active_job"] = None
        strategy["next_run"] = 0
        self.store.put("strategy:" + self.account, strategy)
        self.enabled, self.auto_error, self.auto_last = True, "", 0
        self.store.log("用户主动启用自动交易：" + strategy["inst"])
        return {"enabled": True}

    def auto_tick(self):
        if not self.enabled:
            return
        self.reconcile()
        if not self.enabled or self.unsettled():
            return
        s = self.strategy()
        if s.get("kind") != "tradingagents_original":
            raise Problem("旧版策略已停用，请重新配置")
        active = s.get("active_job")
        if active:
            job = self.research.get(active)
            if job.get("source") in ("briefing", "symbol", "chat") :
                raise Problem("每日资讯不能用于自动交易")
            if job["status"] in ("queued", "running"):
                self.auto_last = time.time()
                return
            if job["status"] != "complete":
                raise Problem("TradingAgents 分析未完成，自动交易已暂停")
            if (job["account"] != self.account or job["environment"] != self.environment or job["inst"] != s["inst"]
                    or time.time() - job["finished"] > 900 or job["settings"].get("revision") != self.ai.get("revision")):
                raise Problem("分析结果与当前设置不符或已过期")
            if job["rating"] == "REVIEW":
                raise Problem("原版决策要求人工复核（REVIEW），不会自动下单")
            inv = dec(s.get("inventory", "0"))
            side, fraction = execution_direction(job["rating"], inv)
            # Consume a completed report before attempting execution, exactly once.
            s.update(active_job=None, last_job=active, next_run=time.time() + s["interval"] * 60)
            self.store.put("strategy:" + self.account, s)
            if side:
                qty = inv * dec(fraction) if side == "sell" else None
                p = self.build(s["inst"], side, s["amount"], side == "sell" and s["inst"].endswith("-SWAP"), "auto", exact_qty=qty)
                p.update(research_id=active, rating=job["rating"])
                self.submit(p, "auto")
            else:
                self.store.log("TradingAgents 决策 %s：当前仓位无需动作" % job["rating"])
        elif time.time() >= s.get("next_run", 0):
            job = self.research.start(s["inst"], self.ai, self.account, self.environment, self.region, "auto")
            s["active_job"] = job["id"]
            self.store.put("strategy:" + self.account, s)
            self.store.log("自动区开始 TradingAgents 原版分析：" + s["inst"])
        self.auto_last = time.time()

    def exit_strategy(self, data):
        if self.enabled:
            raise Problem("请先关闭自动交易")
        if data.get("confirmation") != "EXIT_STRATEGY":
            raise Problem("请确认退出策略持仓")
        s = self.strategy()
        inv = positive(s.get("inventory", "0"))
        p = self.build(s["inst"], "sell", s["amount"], s["inst"].endswith("-SWAP"), "auto_exit", inv)
        if data.get("preview") is True:
            pid = secrets.token_urlsafe(24)
            self.proposals[pid] = p
            return dict(p, id=pid, expires=p["created"] + 30)
        raise Problem("请先预览退出订单")

    def confirm_exit(self, data):
        if self.enabled or data.get("confirmation") != "CONFIRM_ORDER":
            raise Problem("先停用策略并确认退出订单")
        p = self.proposals.pop(data.get("id"), None)
        if not p or p["source"] != "auto_exit":
            raise Problem("退出订单失效")
        return self.submit(p, "auto_exit")

    def set_ai(self, data):
        if self.enabled:
            raise Problem("修改底座配置前请先关闭自动交易")
        endpoint = str(data.get("endpoint", "")).rstrip("/")
        u = urllib.parse.urlparse(endpoint)
        provider = data.get("provider", "")
        if provider not in ("openai", "anthropic", "google", "deepseek", "qwen-cn", "glm-cn", "openrouter", "openai_compatible", "ollama"):
            raise Problem("请选择支持的模型服务商")
        local = u.scheme == "http" and u.hostname in ("127.0.0.1", "localhost")
        if endpoint and ((u.scheme != "https" and not local) or not u.hostname or u.username or u.password or u.query or u.fragment):
            raise Problem("请填写 HTTPS API 基地址；本机模型允许 localhost 的 HTTP 地址")
        if endpoint.endswith("/chat/completions"):
            endpoint = endpoint[:-len("/chat/completions")]
        quick, deep = str(data.get("quick_model", "")).strip(), str(data.get("deep_model", "")).strip()
        if provider in ("deepseek", "openai", "anthropic", "google", "qwen-cn", "glm-cn"):
            quick, deep = quick.lower(), deep.lower()
        key = str(data.get("key", "")).strip()
        if not key and self.ai and self.ai.get("provider") == provider and self.ai.get("key"):
            key = self.ai["key"]
            if not endpoint and self.ai.get("endpoint"):
                endpoint = self.ai["endpoint"]
        if not quick or not deep or (provider != "ollama" and not key):
            raise Problem("请填写快速模型、深度模型和服务商密钥")
        rounds = int(data.get("debate_rounds", 1))
        risk_rounds = int(data.get("risk_rounds", rounds))
        analysts = data.get("analysts", ["market", "news", "social", "fundamentals"])
        if rounds not in (1,2,3) or risk_rounds not in (1,2,3) or not isinstance(analysts,list) or "market" not in analysts or any(x not in ("market","news","social","fundamentals") for x in analysts):
            raise Problem("请选择原版分析师与 1–3 轮辩论/风控轮次，必须包含行情分析师")
        self.ai = {"provider":provider, "endpoint":endpoint, "key":key, "quick_model":quick,
                   "deep_model":deep, "debate_rounds":rounds, "risk_rounds":risk_rounds,
                   "analysts":list(dict.fromkeys(analysts)), "revision":secrets.token_hex(12)}
        remember = data.get("remember")
        remembered = self.keychain.summary()["ai_saved"]
        if remember is True:
            to_save = {k: v for k, v in self.ai.items() if k != "revision"}
            remembered = self.keychain.save_section("ai", to_save)
        elif remember is False:
            self.keychain.clear_section("ai")
            remembered = False
        return {"configured": True, "remembered": remembered}

    def clear_ai(self):
        if self.enabled:
            raise Problem("修改底座配置前请先关闭自动交易")
        self.ai = None
        self.keychain.clear_section("ai")
        return {"configured": False, "remembered": False}

    def clear_saved_keys(self):
        if self.enabled:
            raise Problem("清除已保存密钥前请先关闭自动交易")
        self.ai = None
        self.data_sources = {}
        self.rag.clear_embedding()
        self.keychain.clear_all()
        self.store.log("已清除 Mac 钥匙串及内存中的研究密钥")
        return {"cleared": True, "keychain": self.keychain.summary()}

    def analyze(self, inst):
        try:
            rag_ctx = self._rag_context_for(inst, f"{inst} 技术面 风险 策略 历史研报")
            return self.research.start(inst, self.ai, self.account, self.environment if self.connected else "live", self.region, rag_context=rag_ctx)
        except ValueError as exc:
            raise Problem(str(exc))

    def analyze_symbol(self, data):
        if self.enabled:
            raise Problem("自动交易运行中，请先停止后再生成专项研报")
        if not self.ai:
            raise Problem("请先在账户与设置配置模型，再生成 Agent 研报")
        if data.get("timeframe", "1h") != "1h":
            raise Problem("专项研报目前支持 1h 周期")
        try:
            row = self.symbols.resolve(data.get("symbol"), data.get("market"), self.region)
            rag_ctx = self._rag_context_for(row["symbol"], f"{row['symbol']} {row['name']} 基本面 技术面 风险 宏观")
            return self.research.start_symbol(row, self.ai, self.region, self.data_sources, rag_context=rag_ctx)
        except ValueError as exc:
            raise Problem(str(exc))

    def research_symbol(self, data):
        """Direct research-page input; resolve names/codes without guessing ambiguous assets."""
        query = data.get("symbol")
        market = data.get("market")
        if not isinstance(query, str) or not query.strip() or len(query) > 80:
            raise Problem("请输入标的代码或名称（最多80字）")
        if market not in ("crypto", "us", "cn", "hk", "commodity"):
            raise Problem("请选择有效的市场类型")
        if self.enabled:
            raise Problem("自动交易运行中，请先停止后再生成专项研报")
        if not self.ai:
            raise Problem("请先在账户与设置配置模型，再生成 Agent 研报")
        from symbols import norm
        try:
            rows = self.symbols.search(query.strip(), market, region=self.region)["items"]
            exact = [r for r in rows if norm(r["symbol"]) == norm(query)]
            if not exact and market == "cn":
                exact = [r for r in rows if r["symbol"].split(".")[0] == query.strip()]
            if not exact and market == "hk":
                from cn_market import normalize_hk_symbol
                try:
                    hk_norm = normalize_hk_symbol(query.strip())
                    exact = [r for r in rows if r["symbol"] == hk_norm]
                except ValueError:
                    exact = []
            if not exact and market in ("crypto", "commodity"):
                exact = [r for r in rows if r.get("kind") == "SPOT" and norm(r["symbol"].split("-")[0]) == norm(query)]
            candidates = exact or rows
            if len(candidates) != 1:
                raise Problem("未找到匹配标的，请检查代码与市场" if not candidates else "匹配到多个标的，请从下拉候选中选择具体交易对")
            row = candidates[0]
            return self.analyze_symbol({"symbol":row["symbol"], "market":row["market"]})
        except ValueError as exc:
            raise Problem(str(exc))

    def set_data_sources(self, data):
        key = str(data.get("fred_key", "")).strip()
        if key and not re.fullmatch(r"[a-z0-9]{32}", key):
            raise Problem("FRED API Key 应为 32 位小写字母或数字，请使用 FRED 账户申请的密钥")
        ts_token = str(data.get("tushare_token", "")).strip()
        if ts_token and not re.fullmatch(r"[a-zA-Z0-9._-]{20,120}", ts_token):
            raise Problem("Tushare Pro Token 格式无效，请检查后重试")
        if data.get("clear_fred") is True:
            self.data_sources.pop("fred_key", None)
        elif key:
            self.data_sources["fred_key"] = key
        if data.get("clear_tushare") is True:
            self.data_sources.pop("tushare_token", None)
        elif ts_token:
            self.data_sources["tushare_token"] = ts_token
        remember = data.get("remember")
        if remember is True:
            if self.data_sources:
                self.keychain.save_section("data_sources", self.data_sources)
            else:
                self.keychain.clear_section("data_sources")
        elif remember is False:
            self.keychain.clear_section("data_sources")
        elif (data.get("clear_fred") is True or data.get("clear_tushare") is True) and self.keychain.summary()["data_sources_saved"]:
            if self.data_sources:
                self.keychain.save_section("data_sources", self.data_sources)
            else:
                self.keychain.clear_section("data_sources")
        return {
            "fred_configured": bool(self.data_sources.get("fred_key")),
            "tushare_configured": bool(self.data_sources.get("tushare_token")),
            "remembered": self.keychain.summary()["data_sources_saved"],
        }

    def daily_briefing(self, data):
        if self.enabled:
            raise Problem("自动交易运行中，请先停止自动交易后再生成资讯，避免占用分析任务")
        try:
            return self.research.start_briefing(self.ai, data.get("topics"), self.account,
                                               self.environment if self.connected else "live", self.region, self.data_sources)
        except ValueError as exc:
            raise Problem(str(exc))

    def status(self):
        orders = [dict(r) for r in self.store.db.execute("SELECT id,created,source,inst,side,notional,state,remote,error FROM orders WHERE account=? ORDER BY created DESC LIMIT 100", (self.account,))]
        for r in orders:
            r["remote"] = json.loads(r["remote"])
        events = [dict(r) for r in self.store.db.execute("SELECT created,message FROM events ORDER BY id DESC LIMIT 20")]
        return {"connected": self.connected, "environment": self.environment, "region": self.region,
                "account": self.account[:8], "enabled": self.enabled, "limits": self.limits(), "strategy": self.strategy(),
                "autoError": self.auto_error, "autoLast": self.auto_last, "ai": bool(self.ai), "orders": orders, "events": events,
                "dataSources": {"fred_configured": bool(self.data_sources.get("fred_key")), "tushare_configured": bool(self.data_sources.get("tushare_token")), "news": "multi_source_rss_cn"},
                "keychain": self.keychain.summary(),
                "rag": self.rag.status(),
                "foundation": self.research.health(), "modelSettings": {k:v for k,v in (self.ai or {}).items() if k not in ("key","endpoint")},
                "research": [{k:v for k,v in j.items() if k not in ("reports", "events", "evidence")} for j in self.research.recent(self.account) if j.get("source") != "briefing"],
                "symbolReports": self.research.recent_symbols(),
                "briefings": [{k:v for k,v in j.items() if k not in ("reports", "events", "evidence")} for j in self.research.recent_briefings()]}

    def worker(self):
        while not self.stop.wait(15):
            with self.lock:
                try:
                    self.reconcile()
                    if self.enabled and time.time() - self.auto_last >= 60:
                        self.auto_tick()
                except Exception as e:
                    self.enabled = False
                    self.auto_error = str(e) if isinstance(e, Problem) else "自动任务异常，请检查订单和连接"
                    self.store.log("自动交易暂停：" + self.auto_error)


class Handler(BaseHTTPRequestHandler):
    server_version = "HarborLocal"

    def log_message(self, *args):
        pass  # no tokens, account details or credentials in access logs

    def respond(self, data, code=200, content_type="application/json; charset=utf-8"):
        raw = json.dumps(data, ensure_ascii=False).encode() if isinstance(data, (dict, list)) else data
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        try:
            self.end_headers()
            self.wfile.write(raw)
        except (BrokenPipeError, ConnectionResetError):
            # Switching symbols cancels obsolete read requests; no error response is possible.
            return

    def guard(self, mutation=False):
        expected = "127.0.0.1:%s" % self.server.server_port
        if self.headers.get("Host") != expected:
            raise Problem("仅允许本机地址访问")
        origin = self.headers.get("Origin")
        if origin and origin != "http://" + expected:
            raise Problem("拒绝跨站请求")
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            raise Problem("拒绝跨站访问")
        cookies = self.headers.get("Cookie", "").split(";")
        cookie_name = "harbor_%s=" % self.server.server_port
        valid = any(c.strip() == cookie_name + self.server.token for c in cookies)
        if not valid:
            raise Problem("请通过启动器打开本地软件")
        if mutation and (self.headers.get("Content-Type", "").split(";")[0] != "application/json" or not hmac.compare_digest(self.headers.get("X-Harbor-Token", ""), self.server.csrf)):
            raise Problem("请求校验失败，请重新打开软件")

    def do_GET(self):
        path = urllib.parse.urlparse(self.path)
        query = urllib.parse.parse_qs(path.query)
        try:
            if path.path == "/launch" and self.headers.get("Host") == "127.0.0.1:%s" % self.server.server_port:
                token = query.get("token", [""])[0]
                if not hmac.compare_digest(token, self.server.token):
                    raise Problem("启动链接已失效")
                self.send_response(303)
                self.send_header("Set-Cookie", "harbor_%s=" % self.server.server_port + token + "; HttpOnly; SameSite=Strict; Path=/")
                self.send_header("Location", "/")
                self.send_header("Referrer-Policy", "no-referrer")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            self.guard()
            if path.path == "/api/session":
                return self.respond({"csrf": self.server.csrf})
            engine = self.server.engine
            # Public research reads do not hold the execution/reconciliation lock.
            if path.path == "/api/capabilities":
                return self.respond({"version":VERSION,"pid":os.getpid(),"port":self.server.server_port,
                                     "features":["symbols","market/kline","market/quote","market/stream","agents/research","tradingagents/chat","rag","rag/chat","research-html","cn/hk","keychain"]})
            if path.path == "/api/rag/status":
                return self.respond(engine.rag.status())
            if path.path == "/api/rag/documents":
                return self.respond({"items": engine.rag.list_documents(query.get("source", [""])[0], query.get("q", [""])[0]), "status": engine.rag.status()})
            if path.path == "/api/rag/document":
                return self.respond(engine.rag.get_document(query.get("id", [""])[0]))
            if path.path == "/api/research-html":
                html_path = engine.research.html_report_path(query.get("id", [""])[0])
                raw = html_path.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Referrer-Policy", "no-referrer")
                self.send_header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'")
                try:
                    self.end_headers()
                    self.wfile.write(raw)
                except (BrokenPipeError, ConnectionResetError):
                    return
                return
            if path.path in ("/api/market/kline", "/api/kline"):
                return self.respond(engine.market_data.kline(query.get("symbol",[""])[0],query.get("market",["crypto"])[0],
                    query.get("timeframe",["1h"])[0],query.get("before",[None])[0]))
            if path.path == "/api/market/quote":
                return self.respond(engine.market_data.quote(query.get("symbol",[""])[0],query.get("market",["crypto"])[0]))
            if path.path == "/api/market/stream":
                from live_feed import stream_market
                return stream_market(self, engine, query.get("symbol",[""])[0], query.get("market",["crypto"])[0], query.get("timeframe",["1h"])[0])
            if path.path == "/api/symbols":
                return self.respond(engine.symbols.search(query.get("q",[""])[0],query.get("market",["all"])[0],
                                                           query.get("kind",[""])[0],engine.region))
            if path.path == "/api/symbol-quotes":
                return self.respond(engine.symbols.quotes(query.get("ids",[""])[0].split(","),engine.region))
            if path.path in ("/api/symbol-market", "/api/symbol-history"):
                row=engine.symbols.resolve(query.get("symbol",[""])[0],query.get("market",[""])[0],engine.region)
                if row["kind"]:
                    raise Problem("OKX 行情请使用原有行情接口")
                before=chart_timestamp(query.get("before",[None])[0]) if path.path.endswith("history") else None
                return self.respond(engine.symbols.yahoo_chart(row,query.get("period",["1H"])[0],before))
            with engine.lock:
                if path.path == "/api/status":
                    return self.respond(engine.status())
                if path.path == "/api/market":
                    return self.respond(engine.market(query.get("inst", ["BTC-USDT"])[0], query.get("period", ["1H"])[0]))
                if path.path == "/api/market-history":
                    return self.respond(engine.market_history(query.get("inst", ["BTC-USDT"])[0],
                                                              query.get("period", ["1H"])[0], query.get("before", [None])[0]))
                if path.path == "/api/instruments":
                    return self.respond(engine.instruments(query.get("kind", ["SPOT"])[0]))
                if path.path == "/api/portfolio":
                    return self.respond(engine.portfolio())
                if path.path == "/api/research":
                    return self.respond(engine.research.get(query.get("id", [""])[0]))
            files = {"/chart.js": ("chart.js", "text/javascript; charset=utf-8"), "/": ("index.html", "text/html; charset=utf-8"), "/app.js": ("app.js", "text/javascript; charset=utf-8"), "/style.css": ("style.css", "text/css; charset=utf-8")}
            if path.path in files:
                name, mime = files[path.path]
                return self.respond((ROOT / "static" / name).read_bytes(), content_type=mime)
            self.respond({"error": "页面不存在"}, 404)
        except (Problem, ValueError) as e:
            self.respond({"error": str(e)}, 400)
        except Exception:
            self.respond({"error": "本地请求失败，请检查连接或重新启动"}, 500)

    def do_POST(self):
        try:
            self.guard(mutation=True)
            length = int(self.headers.get("Content-Length", "0"))
            max_len = 14_500_000 if self.path == "/api/rag/documents" else 64000 if self.path in ("/api/tradingagents/chat", "/api/rag/chat") else 20000
            if length <= 0 or length > max_len:
                raise Problem("请求大小不正确")
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise Problem("请求格式不正确")
            e = self.server.engine
            # Long model calls and read-only RAG endpoints must not block trading controls.
            if self.path == "/api/tradingagents/chat":
                from chat_bridge import stream_chat
                return stream_chat(self,e,data)
            if self.path == "/api/rag/chat":
                from rag_chat import stream_rag_chat
                return stream_rag_chat(self, e, data)
            if self.path == "/api/rag/documents":
                return self.respond(e.rag.ingest_upload(data))
            if self.path == "/api/rag/documents/delete":
                return self.respond(e.rag.delete_document(str(data.get("id", ""))))
            if self.path == "/api/rag/sync-history":
                return self.respond(e.sync_rag_history())
            if self.path == "/api/rag/seed-demo":
                return self.respond(e.rag.seed_demo_documents())
            if self.path == "/api/rag/search":
                return self.respond(e.rag.search(data.get("query", ""), top_k=data.get("topK", 5), symbol=data.get("symbol", ""), source_type=data.get("sourceType", "")))
            if self.path == "/api/rag/embedding":
                return self.respond(e.configure_rag_embedding(data))
            if self.path == "/api/rag/reindex":
                return self.respond(e.rag.reindex_vectors())
            if self.path == "/api/agents/research":
                return self.respond(e.research_symbol(data))
            if self.path == "/api/agents/analyze":
                return self.respond(e.analyze_symbol(data))
            if self.path == "/api/analyze":
                return self.respond(e.analyze(str(data.get("inst", "BTC-USDT"))))
            if self.path == "/api/auto" and data.get("enabled") is not True:
                # Fail closed immediately even if an in-flight read holds the engine lock.
                e.enabled = False
            actions = {"/api/connect": lambda: e.connect(data), "/api/disconnect": e.disconnect,
                       "/api/data-sources": lambda: e.set_data_sources(data),
                       "/api/briefing": lambda: e.daily_briefing(data),
                       "/api/limits": lambda: e.save_limits(data), "/api/preview": lambda: e.preview(data),
                       "/api/confirm": lambda: e.confirm(data), "/api/cancel": lambda: e.cancel(data),
                       "/api/strategy": lambda: e.save_strategy(data), "/api/auto": lambda: e.toggle_auto(data),
                       "/api/auto-preview": e.auto_review,
                       "/api/research-cancel": lambda: e.research.cancel(data.get("id")) or {},
                       "/api/exit-preview": lambda: e.exit_strategy(data), "/api/exit-confirm": lambda: e.confirm_exit(data),
                       "/api/reconcile": lambda: e.reconcile() or {}, "/api/ai": lambda: e.set_ai(data),
                       "/api/ai/clear": e.clear_ai, "/api/keychain/clear": e.clear_saved_keys}
            if self.path not in actions:
                return self.respond({"error": "操作不存在"}, 404)
            with e.lock:
                result = actions[self.path]()
            self.respond(result)
        except (Problem, ValueError, TypeError) as error:
            self.respond({"error": str(error) if isinstance(error, Problem) else "请求格式不正确"}, 400)
        except Exception:
            if self.path.startswith(("/api/rag/", "/api/tradingagents/")):
                self.respond({"error": "AI 追问服务异常，请检查模型配置或稍后重试"}, 500)
            else:
                self.respond({"error": "操作未完成，请刷新订单记录核对状态"}, 500)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--data-dir", default=str(ROOT / "data"))
    args = parser.parse_args()
    data_dir = Path(args.data_dir)
    data_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    instance_lock = (data_dir / "instance.lock").open("a")
    os.chmod(data_dir / "instance.lock", 0o600)
    try:
        fcntl.flock(instance_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        launch = data_dir / "launch-url.txt"
        if launch.exists() and not args.no_browser:
            webbrowser.open(launch.read_text().strip())
        print("工作台已经运行，已保留当前交易状态。若刚更新程序，请先退出旧 Harbor（终端启动则按 Ctrl+C），再重新启动；关闭浏览器不等于退出后端。")
        return
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError as error:
        if error.errno in (48, 98):
            print("启动失败：端口被占用。请关闭已有程序，或使用 --port 指定其他端口。")
        else:
            print("启动失败：本机网络监听被系统限制（错误 %s）。" % error.errno)
        return
    engine = Engine(args.data_dir)
    server.engine, server.token, server.csrf = engine, secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    url = "http://127.0.0.1:%s/launch?token=%s" % (server.server_port, server.token)
    (Path(args.data_dir) / "launch-url.txt").write_text(url)
    os.chmod(Path(args.data_dir) / "launch-url.txt", 0o600)
    print("Harbor Trader 已启动：http://127.0.0.1:%s" % server.server_port, flush=True)
    import shlex
    print("接口版本："+VERSION+"；PID="+str(os.getpid())+"；支持 /api/symbols、/api/market/kline、/api/market/quote", flush=True)
    print("重启步骤：先退出 Harbor（终端运行则 Ctrl+C），然后执行：", flush=True)
    print(shlex.join([str(ROOT / ".venv/bin/python"),"-E","-B",str(ROOT / "app.py"),"--port",str(args.port),"--data-dir",str(data_dir.resolve())]), flush=True)
    print("自动交易关闭。关闭此程序会停止本地监控，但不会关闭平台上的持仓。", flush=True)
    threading.Thread(target=engine.worker, daemon=True).start()
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        engine.stop.set()
        engine.enabled = False
        engine.research.close()
        engine.rag.close()
        server.server_close()


if __name__ == "__main__":
    main()
