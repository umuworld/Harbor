"""Free real-time market streaming (SSE) for Harbor.

- OKX (crypto & XAUT): connects directly to OKX free public WebSocket
  (tickers + live candle channel) and relays sub-second updates over SSE,
  automatically falling back to 2s REST polling if WS is unavailable.
- A-share (CN): 2–3s adaptive Eastmoney/Sina Level-1 snapshot + intraday tail
  candle updates during trading/auction hours; automatically throttles to 30s
  and flags closed/lunch sessions outside trading hours.
- HK / US / Commodity futures: adaptive public polling with explicit delay &
  session labeling (no fabricated prices).

Strictly read-only; never holds the execution lock or triggers orders.
"""
import asyncio
import json
import math
import re
import time
import urllib.request

from cn_market import market_session_status
from market_data import PERIODS, normalize_symbol

OKX_WS_HOSTS = {
    "global": "wss://ws.okx.com:8443",
    "eea": "wss://wseea.okx.com:8443",
    "us": "wss://wsus.okx.com:8443",
}


def okx_ws_urls(region="global", environment="live"):
    if environment == "demo":
        base = "wss://wspap.okx.com:8443"
        suffix = "?brokerId=9999"
    else:
        base = OKX_WS_HOSTS.get(region, OKX_WS_HOSTS["global"])
        suffix = ""
    return (
        f"{base}/ws/v5/public{suffix}",
        f"{base}/ws/v5/business{suffix}",
    )


def resolve_http_proxy():
    """Return HTTP(S) proxy URL if configured; avoids websockets failing on macOS socks entries."""
    proxies = urllib.request.getproxies() or {}
    http_proxy = proxies.get("https") or proxies.get("http") or None
    if http_proxy and not re.match(r"^https?://", http_proxy, re.I):
        http_proxy = "http://" + http_proxy
    return http_proxy


def _finite_pos(value):
    try:
        n = float(value)
        return n if math.isfinite(n) and n > 0 else None
    except (ValueError, TypeError):
        return None


def _finite_nonneg(value):
    try:
        n = float(value)
        return n if math.isfinite(n) and n >= 0 else None
    except (ValueError, TypeError):
        return None


def parse_okx_ws_ticker(msg, expected_inst):
    """Parse an OKX public tickers WebSocket message into a normalized Harbor ticker."""
    if not isinstance(msg, dict):
        return None
    arg = msg.get("arg") or {}
    if arg.get("channel") != "tickers":
        return None
    rows = msg.get("data")
    if not isinstance(rows, list) or not rows:
        return None
    d = rows[0]
    if not isinstance(d, dict) or d.get("instId") != expected_inst:
        return None
    last = _finite_pos(d.get("last"))
    if last is None:
        return None
    open24h = _finite_pos(d.get("open24h"))
    try:
        ts = int(d.get("ts"))
    except (ValueError, TypeError):
        ts = int(time.time() * 1000)
    if ts <= 0:
        return None
    return {"last": last, "open24h": open24h, "ts": ts}


def parse_okx_ws_candle(msg, expected_inst, expected_period):
    """Parse an OKX business candle WebSocket message into a validated Harbor OHLCV bar."""
    if not isinstance(msg, dict):
        return None
    arg = msg.get("arg") or {}
    if arg.get("channel") != f"candle{expected_period}" or arg.get("instId") != expected_inst:
        return None
    rows = msg.get("data")
    if not isinstance(rows, list) or not rows:
        return None
    row = rows[0]
    if not isinstance(row, (list, tuple)) or len(row) < 9:
        return None
    try:
        t = int(row[0])
    except (ValueError, TypeError):
        return None
    o, h, l, c = (_finite_pos(row[i]) for i in (1, 2, 3, 4))
    v = _finite_nonneg(row[5])
    if (
        t <= 0
        or any(x is None for x in (o, h, l, c, v))
        or h < max(o, c, l)
        or l > min(o, c, h)
        or str(row[8]) not in ("0", "1")
    ):
        return None
    return {
        "t": t,
        "open": o,
        "high": h,
        "low": l,
        "close": c,
        "volume": v,
        "confirmed": str(row[8]) == "1",
    }


def _is_okx_symbol(symbol, market):
    return market in ("crypto", "commodity") and bool(re.fullmatch(r"[A-Z0-9]{1,20}-USDT(?:-SWAP)?", symbol))


def validate_stream_target(engine, symbol, market, timeframe="1h"):
    """Validate and resolve a stream target before sending HTTP 200 SSE headers."""
    from app import CHART_PERIODS, chart_period

    norm_symbol = normalize_symbol(symbol, market)
    period = PERIODS.get(timeframe, timeframe)
    if period not in CHART_PERIODS:
        raise ValueError("请选择一分钟、五分钟、十五分钟、一小时、四小时、一日、三日、一周或一月")
    if _is_okx_symbol(norm_symbol, market):
        expected = "commodity" if norm_symbol.split("-")[0] in ("XAU", "XAUT") else "crypto"
        if market != expected:
            raise ValueError("标的与所选市场不一致")
        chart_period(norm_symbol, period)
        environment = engine.environment if engine.connected else "live"
        return {
            "kind": "okx",
            "symbol": norm_symbol,
            "market": market,
            "period": period,
            "environment": environment,
            "region": engine.region,
            "row": None,
        }
    if norm_symbol in ("XAU-USD", "XAG-USD"):
        raise ValueError("现货黄金/白银尚未配置可用行情源")
    row = engine.symbols.resolve(norm_symbol, market, engine.region)
    if row.get("kind"):
        raise ValueError("标的市场不一致")
    return {
        "kind": "public",
        "symbol": norm_symbol,
        "market": market,
        "period": period,
        "environment": "public",
        "region": engine.region,
        "row": row,
    }


class _StreamClosed(Exception):
    pass


def _make_sender(handler, max_events=None):
    sent = {"count": 0}

    def send(event, payload):
        line = (
            "event: "
            + event
            + "\ndata: "
            + json.dumps(payload, ensure_ascii=False, allow_nan=False)
            + "\n\n"
        ).encode("utf-8")
        try:
            handler.wfile.write(line)
            handler.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError) as exc:
            raise _StreamClosed() from exc
        sent["count"] += 1
        if max_events is not None and sent["count"] >= max_events:
            raise _StreamClosed()

    def ping():
        try:
            handler.wfile.write(b": ping\n\n")
            handler.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError) as exc:
            raise _StreamClosed() from exc

    return send, ping


def _server_stopping(handler):
    srv = getattr(handler, "server", None)
    return bool(getattr(srv, "_BaseServer__shutdown_request", False))


def _stream_okx(handler, engine, target, send, ping, stop_event=None):
    """Relay OKX public WebSocket (tickers + candle) with automatic REST fallback."""
    inst = target["symbol"]
    market = target["market"]
    period = target["period"]
    environment = target["environment"]
    region = target["region"]
    public_url, biz_url = okx_ws_urls(region, environment)
    proxy = resolve_http_proxy()

    try:
        import websockets
    except ImportError:
        websockets = None

    if websockets is None:
        _stream_okx_rest_fallback(handler, engine, target, send, ping, stop_event=stop_event)
        return

    async def runner():
        queue = asyncio.Queue(maxsize=64)
        done = asyncio.Event()

        async def consume_ws(url, channel, kind_tag):
            backoff = 1.0
            while not done.is_set() and not _server_stopping(handler):
                if stop_event is not None and stop_event.is_set():
                    break
                try:
                    async with websockets.connect(
                        url,
                        proxy=proxy,
                        open_timeout=8,
                        ping_interval=20,
                        ping_timeout=10,
                        close_timeout=2,
                    ) as ws:
                        backoff = 1.0
                        await ws.send(json.dumps({"op": "subscribe", "args": [{"channel": channel, "instId": inst}]}))
                        if kind_tag == "ticker":
                            await queue.put(("ws_up", None))
                        while not done.is_set() and not _server_stopping(handler):
                            if stop_event is not None and stop_event.is_set():
                                break
                            try:
                                raw = await asyncio.wait_for(ws.recv(), timeout=15)
                            except asyncio.TimeoutError:
                                continue
                            if not raw or raw == "pong":
                                continue
                            try:
                                msg = json.loads(raw)
                            except ValueError:
                                continue
                            if kind_tag == "ticker":
                                tk = parse_okx_ws_ticker(msg, inst)
                                if tk:
                                    if queue.full():
                                        try:
                                            queue.get_nowait()
                                        except asyncio.QueueEmpty:
                                            pass
                                    await queue.put(("ticker", tk))
                            else:
                                bar = parse_okx_ws_candle(msg, inst, period)
                                if bar:
                                    if queue.full():
                                        try:
                                            queue.get_nowait()
                                        except asyncio.QueueEmpty:
                                            pass
                                    await queue.put(("candle", bar))
                except asyncio.CancelledError:
                    raise
                except Exception:
                    if kind_tag == "ticker":
                        await queue.put(("ws_down", None))
                    await asyncio.sleep(min(backoff, 15.0))
                    backoff = min(backoff * 2.0, 15.0)

        t_pub = asyncio.create_task(consume_ws(public_url, "tickers", "ticker"))
        t_biz = asyncio.create_task(consume_ws(biz_url, f"candle{period}", "candle"))
        ws_connected = False
        last_ticker_emit = 0.0
        last_ticker_key = None
        last_rest_poll = 0.0
        last_ping = time.monotonic()

        try:
            send(
                "status",
                {
                    "instId": inst,
                    "environment": environment,
                    "mode": "connecting",
                    "session": "open",
                    "label": "正在连接 OKX 实时推流…",
                    "delayed": False,
                },
            )
            while not _server_stopping(handler):
                if stop_event is not None and stop_event.is_set():
                    break
                try:
                    kind, payload = await asyncio.wait_for(queue.get(), timeout=1.0)
                except asyncio.TimeoutError:
                    now = time.monotonic()
                    if not ws_connected and now - last_rest_poll >= 2.0:
                        last_rest_poll = now
                        try:
                            q = await asyncio.to_thread(engine.market_data.quote, inst, market)
                            send(
                                "ticker",
                                {
                                    "instId": inst,
                                    "environment": q.get("environment", environment),
                                    "ticker": q["ticker"],
                                    "changeBasis": "24h",
                                    "source": "OKX · REST 轮询",
                                    "session": "open",
                                    "sessionLabel": "OKX 2s 轮询",
                                    "delayed": False,
                                },
                            )
                            last_ping = now
                        except Exception:
                            pass
                    if now - last_ping >= 15.0:
                        ping()
                        last_ping = now
                    continue

                now = time.monotonic()
                if kind == "ws_up":
                    ws_connected = True
                    send(
                        "status",
                        {
                            "instId": inst,
                            "environment": environment,
                            "mode": "ws",
                            "session": "open",
                            "label": "OKX 实时推流 · WS",
                            "delayed": False,
                        },
                    )
                    last_ping = now
                elif kind == "ws_down":
                    if ws_connected or last_rest_poll == 0.0:
                        ws_connected = False
                        send(
                            "status",
                            {
                                "instId": inst,
                                "environment": environment,
                                "mode": "poll",
                                "session": "open",
                                "label": "OKX 实时断线 · 2s 降级轮询",
                                "delayed": False,
                            },
                        )
                        last_ping = now
                elif kind == "ticker":
                    tkey = (payload["last"], payload["ts"])
                    if tkey != last_ticker_key and (now - last_ticker_emit >= 0.25):
                        last_ticker_key = tkey
                        last_ticker_emit = now
                        send(
                            "ticker",
                            {
                                "instId": inst,
                                "environment": environment,
                                "ticker": payload,
                                "changeBasis": "24h",
                                "source": "OKX WebSocket · 实时",
                                "session": "open",
                                "sessionLabel": "OKX 实时推流 · WS",
                                "delayed": False,
                            },
                        )
                        last_ping = now
                elif kind == "candle":
                    send(
                        "candle",
                        {
                            "instId": inst,
                            "environment": environment,
                            "period": period,
                            "candle": payload,
                            "source": "OKX WebSocket · 实时",
                        },
                    )
                    last_ping = now
        finally:
            done.set()
            for task in (t_pub, t_biz):
                task.cancel()
            await asyncio.gather(t_pub, t_biz, return_exceptions=True)

    loop = asyncio.new_event_loop()
    try:
        loop.run_until_complete(runner())
    finally:
        loop.close()


def _stream_okx_rest_fallback(handler, engine, target, send, ping, stop_event=None):
    inst = target["symbol"]
    market = target["market"]
    environment = target["environment"]
    send(
        "status",
        {
            "instId": inst,
            "environment": environment,
            "mode": "poll",
            "session": "open",
            "label": "OKX 2s 实时轮询",
            "delayed": False,
        },
    )
    while not _server_stopping(handler):
        if stop_event is not None and stop_event.is_set():
            break
        try:
            q = engine.market_data.quote(inst, market)
            send(
                "ticker",
                {
                    "instId": inst,
                    "environment": q.get("environment", environment),
                    "ticker": q["ticker"],
                    "changeBasis": "24h",
                    "source": "OKX · 公开行情",
                    "session": "open",
                    "sessionLabel": "OKX 2s 实时轮询",
                    "delayed": False,
                },
            )
        except _StreamClosed:
            raise
        except Exception:
            ping()
        for _ in range(4):
            if _server_stopping(handler) or (stop_event is not None and stop_event.is_set()):
                return
            time.sleep(0.5)


def _stream_public_polling(handler, engine, target, send, ping, stop_event=None):
    """Adaptive SSE polling for A-shares (3s open / 30s closed), HK (5s/30s), and US/Commodity (10s)."""
    inst = target["symbol"]
    market = target["market"]
    period = target["period"]
    row = target["row"]
    last_status_key = None
    last_candle_sync = 0.0
    intraday = period in ("1m", "5m", "15m", "1H")

    while not _server_stopping(handler):
        if stop_event is not None and stop_event.is_set():
            break
        sess = market_session_status(market)
        mode = (
            "closed"
            if sess["session"] in ("closed", "lunch")
            else ("delayed" if sess["delayed"] else "live")
        )
        status_key = (mode, sess["sessionLabel"], sess["intervalSeconds"])
        if status_key != last_status_key:
            last_status_key = status_key
            send(
                "status",
                {
                    "instId": inst,
                    "environment": "public",
                    "mode": mode,
                    "session": sess["session"],
                    "label": sess["sessionLabel"],
                    "intervalSeconds": sess["intervalSeconds"],
                    "delayed": sess["delayed"],
                },
            )

        try:
            q = engine.market_data.quote(inst, market)
            send(
                "ticker",
                {
                    "instId": inst,
                    "environment": "public",
                    "ticker": q["ticker"],
                    "changeBasis": "previousClose",
                    "source": q.get("source", ""),
                    "currency": q.get("currency", row.get("currency", "")),
                    "turnoverRatePct": q.get("turnoverRatePct"),
                    "volumeRatio": q.get("volumeRatio"),
                    "session": sess["session"],
                    "sessionLabel": sess["sessionLabel"],
                    "delayed": sess["delayed"],
                },
            )
        except _StreamClosed:
            raise
        except Exception:
            ping()

        # Sync latest OHLCV tail bars during open sessions on intraday periods
        now = time.monotonic()
        candle_every = 10.0 if (market == "cn" and period in ("1m", "5m", "15m")) else 20.0
        if sess["session"] in ("open", "auction") and intraday and (now - last_candle_sync >= candle_every):
            last_candle_sync = now
            try:
                chart_fn = getattr(type(engine.symbols), "chart", None)
                res = engine.symbols.chart(row, period) if callable(chart_fn) else engine.symbols.yahoo_chart(row, period)
                tail = (res.get("candles") or [])[-2:]
                for bar in tail:
                    send(
                        "candle",
                        {
                            "instId": inst,
                            "environment": "public",
                            "period": period,
                            "candle": bar,
                            "source": res.get("source", ""),
                        },
                    )
            except _StreamClosed:
                raise
            except Exception:
                pass

        wait_sec = max(2, int(sess["intervalSeconds"]))
        steps = wait_sec * 2
        elapsed_ping = 0.0
        for _ in range(steps):
            if _server_stopping(handler) or (stop_event is not None and stop_event.is_set()):
                return
            time.sleep(0.5)
            elapsed_ping += 0.5
            if elapsed_ping >= 15.0:
                ping()
                elapsed_ping = 0.0


def stream_market(handler, engine, symbol, market, timeframe="1h", max_events=None, stop_event=None):
    """HTTP SSE handler entry point for /api/market/stream."""
    from app import Problem

    try:
        target = validate_stream_target(engine, symbol, market, timeframe)
    except (ValueError, TypeError) as exc:
        raise Problem(str(exc))

    handler.send_response(200)
    handler.send_header("Content-Type", "text/event-stream; charset=utf-8")
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("X-Accel-Buffering", "no")
    handler.send_header("Connection", "close")
    handler.send_header("X-Content-Type-Options", "nosniff")
    handler.end_headers()
    handler.close_connection = True

    send, ping = _make_sender(handler, max_events=max_events)
    try:
        if target["kind"] == "okx":
            _stream_okx(handler, engine, target, send, ping, stop_event=stop_event)
        else:
            _stream_public_polling(handler, engine, target, send, ping, stop_event=stop_event)
    except _StreamClosed:
        return
