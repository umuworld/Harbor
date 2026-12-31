"""Process boundary between the UI/execution shell and the original TradingAgents."""
import json
import os
import re
import subprocess
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
UPSTREAM_COMMIT = "1394a3f72aa4393e1a98f51b382434c4b4c2d972"
MAX_CONCURRENT_SYMBOL_JOBS = 3
RATINGS = {"Buy", "Overweight", "Hold", "Underweight", "Sell", "REVIEW"}
BRIEFING_TOPICS = ("BTC-USD", "XAUT-USD", "SPY", "^KS11", "^N225", "000001.SS")
ALLOWED_BRIEFING_TOPICS = BRIEFING_TOPICS + ("^HSI",)


def china_date():
    return datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")


def briefing_topics(topics=None):
    topics = list(BRIEFING_TOPICS) if topics is None else topics
    if (not isinstance(topics, list) or not topics or len(topics) > len(ALLOWED_BRIEFING_TOPICS)
            or len(topics) != len(dict.fromkeys(topics))
            or any(not isinstance(t, str) or t not in ALLOWED_BRIEFING_TOPICS for t in topics)):
        raise ValueError("请选择加密货币、黄金、美股、韩国、日本、中国 A 股或港股中的至少一个资讯主题")
    return list(dict.fromkeys(topics))


class Research:
    def __init__(self, data_dir, on_complete=None):
        self.root = Path(data_dir) / "research"
        self.root.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.memory_path = self.root / "shared-memory" / "trading_memory.md"
        self.on_complete = on_complete
        self.lock = threading.RLock()
        self.jobs = {}
        self.processes = {}
        restored, counts = [], {"briefing": 0, "research": 0, "symbol": 0, "chat": 0}
        for path in sorted(self.root.glob("*/shell-result.json"), key=lambda p: p.stat().st_mtime, reverse=True):
            try:
                job = json.loads(path.read_text())
                if job["id"] == path.parent.name and job["status"] in ("complete", "failed", "canceled"):
                    category = job["source"] if job.get("source") in ("briefing","symbol","chat") else "research"
                    if counts[category] < 20:
                        restored.append(job)
                        counts[category] += 1
                    if all(n == 20 for n in counts.values()):
                        break
            except (ValueError, KeyError, OSError):
                continue
        for job in reversed(restored):
            self.jobs[job["id"]] = job

    def health(self):
        python = ROOT / ".venv/bin/python"
        source = ROOT / "vendor/TradingAgents/tradingagents/graph/trading_graph.py"
        return {"name": "TauricResearch/TradingAgents", "version": "0.6.0", "commit": UPSTREAM_COMMIT,
                "installed": python.exists() and source.exists(), "source": "vendor/TradingAgents",
                "url": "https://github.com/TauricResearch/TradingAgents/tree/" + UPSTREAM_COMMIT}

    def start(self, inst, model_config, account="", environment="live", region="global", source="manual", rag_context=None):
        if not model_config:
            raise ValueError("请先配置 TradingAgents 的模型与密钥，原版分析需要调用模型")
        if not self.health()["installed"]:
            raise ValueError("TradingAgents 运行环境未安装，请运行安装底座启动器")
        if not re.fullmatch(r"[A-Z0-9]{1,20}-USDT(?:-SWAP)?", inst):
            raise ValueError("请选择有效的 OKX USDT 产品")
        meta = {"rag": rag_context} if rag_context else None
        return self._start(inst, model_config, account, environment, region, source, meta)

    def start_briefing(self, model_config, topics=None, account="", environment="live", region="global", data_sources=None):
        """Generate today's informational news report; no ratings or trading graph."""
        if (not isinstance(model_config, dict) or not model_config.get("provider")
                or not model_config.get("quick_model")
                or (model_config["provider"] != "ollama" and not model_config.get("key"))):
            raise ValueError("请先在账户与设置中配置 TradingAgents 模型与密钥，再生成每日资讯")
        if not self.health()["installed"]:
            raise ValueError("TradingAgents 运行环境未安装，请运行安装底座启动器")
        topics = briefing_topics(topics)
        return self._start("DAILY-BRIEFING", model_config, account, environment, region, "briefing",
                           {"topics": topics, "date": china_date(), "timezone": "Asia/Shanghai"}, data_sources)

    def start_symbol(self, descriptor, model_config, region="global", data_sources=None, rag_context=None):
        if not model_config or not self.health()["installed"]:
            raise ValueError("请先安装 TradingAgents 并配置模型")
        meta = {"descriptor":descriptor,"market":descriptor["market"],"timeframe":"1h","date":china_date()}
        if rag_context:
            meta["rag"] = rag_context
        return self._start(descriptor["symbol"], model_config, "", "public", region, "symbol", meta, data_sources)

    def start_chat(self, descriptor, model_config, region, request, data_sources=None, rag_context=None):
        if not model_config or not self.health()["installed"]:
            raise ValueError("请先安装 TradingAgents 并配置模型")
        meta = {"descriptor":descriptor,"market":descriptor["market"],"date":china_date(),**request}
        if rag_context:
            meta["rag"] = rag_context
        return self._start(descriptor["symbol"],model_config,"","public",region,"chat", meta, data_sources)

    def html_report_path(self, jid):
        if not isinstance(jid, str) or not re.fullmatch(r"[a-f0-9]{32}", jid):
            raise ValueError("无效的报告标识")
        path = self.root / jid / "original-report" / "complete_report.html"
        if not path.is_file():
            raise ValueError("该分析尚未生成原版 TradingAgents HTML 完整报告")
        return path

    def recent_symbols(self):
        with self.lock:
            return [{k:v for k,v in j.items() if k not in ("reports","events","evidence")}
                    for j in sorted(self.jobs.values(),key=lambda j:j["created"],reverse=True)
                    if j.get("source")=="symbol"][:20]

    def _start(self, inst, model_config, account, environment, region, source, metadata=None, data_sources=None):
        with self.lock:
            active = [j for j in self.jobs.values() if j["status"] in ("queued", "running")]
            if source == "symbol":
                if any(j.get("source") != "symbol" for j in active):
                    raise ValueError("已有其他类型的 TradingAgents 任务运行中，请等待完成或取消")
                if any(j.get("inst") == inst for j in active):
                    raise ValueError(f"{inst} 正在生成专项研报，请勿重复提交")
                if len(active) >= MAX_CONCURRENT_SYMBOL_JOBS:
                    raise ValueError(f"最多同时生成 {MAX_CONCURRENT_SYMBOL_JOBS} 个标的的专项研报，请等待任一完成或取消")
            elif active:
                raise ValueError("已有 TradingAgents 分析运行中，请等待完成或取消")
            jid = uuid.uuid4().hex
            job = {"id": jid, "inst": inst, "account": account, "environment": environment,
                   "source": source, "status": "queued", "stage": "准备原版分析图", "created": time.time(),
                   "finished": None, "reports": {}, "rating": None, "error": "", "events": [],
                   "engine": self.health(), "settings": {k: v for k, v in model_config.items() if k not in ("key", "endpoint")}}
            job.update(metadata or {})
            if source == "briefing":
                job["stage"] = "准备原版新闻分析师"
            self.jobs[jid] = job
            packet = {"inst": inst, "model": dict(model_config), "data_dir": str(self.root / jid),
                      "memory_log_path": str(self.memory_path),
                      "environment": environment, "region": region, "source": source, **(metadata or {})}
            if source in ("briefing", "symbol", "chat"):
                packet["data_sources"] = {
                    "fred_key": (data_sources or {}).get("fred_key", ""),
                    "tushare_token": (data_sources or {}).get("tushare_token", ""),
                }
            threading.Thread(target=self._run, args=(jid, packet), daemon=True).start()
            return self.get(jid)

    def get(self, jid):
        with self.lock:
            if jid not in self.jobs:
                raise ValueError("分析记录不存在")
            return json.loads(json.dumps(self.jobs[jid]))

    def recent(self, account):
        with self.lock:
            return [self.get(jid) for jid, j in reversed(list(self.jobs.items()))
                    if j["account"] == account and j.get("source") not in ("briefing", "symbol", "chat")][:20]

    def recent_briefings(self):
        """Public news history remains visible after an account switch or disconnect."""
        with self.lock:
            return [self.get(jid) for jid, j in sorted(self.jobs.items(), key=lambda item: item[1].get("created", 0), reverse=True)
                    if j.get("source") == "briefing"][:20]

    def cancel(self, jid):
        with self.lock:
            j = self.jobs.get(jid)
            if not j or j["status"] not in ("queued", "running"):
                return
            j.update(status="canceled", stage="已取消", finished=time.time())
            p = self.processes.get(jid)
            if p and p.poll() is None:
                p.terminate()

    def close(self):
        for jid in list(self.jobs):
            self.cancel(jid)

    def _run(self, jid, packet):
        p = None
        # No exchange credentials or unrelated provider credentials inherited.
        env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG", "SSL_CERT_FILE", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY") if k in os.environ}
        env.update(PYTHONUNBUFFERED="1", PYTHONDONTWRITEBYTECODE="1", PYTHON_DOTENV_DISABLED="1", LANGCHAIN_TRACING_V2="false", LANGSMITH_TRACING="false",
                   XDG_CACHE_HOME=str(self.root / "cache"))
        try:
            with self.lock:
                if self.jobs[jid]["status"] == "canceled":
                    return
                p = subprocess.Popen([str(ROOT / ".venv/bin/python"), "-B", str(ROOT / "ta_worker.py")],
                                     cwd=str(ROOT), env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                     stderr=subprocess.DEVNULL, text=True, bufsize=1)
                self.processes[jid] = p
                self.jobs[jid].update(status="running", stage="初始化 TradingAgents")
            timer = threading.Timer(1800, lambda: p.kill() if p.poll() is None else None)
            timer.daemon = True; timer.start()
            p.stdin.write(json.dumps(packet) + "\n"); p.stdin.close()
            packet["model"].pop("key", None)
            packet.pop("data_sources", None)
            for line in p.stdout:
                if not line.startswith("HARBOR_EVENT "):
                    continue
                event = json.loads(line[len("HARBOR_EVENT "):])
                with self.lock:
                    j = self.jobs[jid]
                    if j["status"] == "canceled":
                        continue
                    if event.get("type") == "progress":
                        j["stage"] = event["stage"]
                        j["reports"].update(event.get("reports", {}))
                        if event.get("evidence"):
                            j["evidence"] = event["evidence"]
                            j["data_quality"] = briefing_quality(j["evidence"])
                        j["events"].append({"time": time.time(), "stage": event["stage"]})
                        j["events"] = j["events"][-80:]
                    elif event.get("type") == "result":
                        rating = event.get("rating", "REVIEW")
                        informational = j["source"] == "briefing"
                        j.update(status="complete", stage="每日资讯已生成" if informational else "原版组合经理已完成决策", finished=time.time(),
                                 rating=None if informational else rating if rating in RATINGS else "REVIEW", reports=event.get("reports", {}),
                                 evidence=event.get("evidence", {}), engine=event.get("engine", self.health()))
                        if informational:
                            j["data_quality"] = briefing_quality(j["evidence"])
                    elif event.get("type") == "error":
                        j["events"].append({"time": time.time(), "stage": "分析未完成"})
                        j["events"] = j["events"][-80:]
                        j.update(status="failed", stage="分析未完成", error=event.get("error", "原版运行失败"), finished=time.time())
            p.wait(timeout=10); timer.cancel()
            with self.lock:
                if self.jobs[jid]["status"] in ("queued", "running"):
                    self.jobs[jid].update(status="failed", stage="分析未完成", error="TradingAgents 进程中断或超时，没有生成可执行决策", finished=time.time())
        except Exception:
            with self.lock:
                if self.jobs[jid]["status"] != "canceled":
                    self.jobs[jid].update(status="failed", stage="分析未完成", error="TradingAgents 运行失败，请检查模型设置和本地依赖", finished=time.time())
        finally:
            if p and p.poll() is None:
                p.kill(); p.wait()
            with self.lock:
                self.processes.pop(jid, None)
                target = self.root / jid
                target.mkdir(parents=True, exist_ok=True, mode=0o700)
                finished_job = json.loads(json.dumps(self.jobs[jid]))
                (target / "shell-result.json").write_text(json.dumps(finished_job, ensure_ascii=False, indent=2))
            if self.on_complete and finished_job.get("status") == "complete":
                try:
                    self.on_complete(finished_job)
                except Exception:
                    pass


def briefing_quality(evidence):
    """Completion of prose never implies successful data retrieval."""
    topics = evidence.get("topics", {})
    quality = [v.get("data_quality", {}) for v in topics.values()]
    if not quality or any(not q for q in quality):
        return "unknown"
    if all(q.get("news") == "unavailable" for q in quality):
        return "unavailable"
    if any(q.get("news") != "available" or q.get("macro") != "available" for q in quality):
        return "limited"
    return "available"


def execution_direction(rating, inventory):
    """PM ratings describe long exposure; Sell must never silently become a short."""
    if rating in ("Buy", "Overweight") and inventory == 0:
        return "buy", 1
    if rating == "Sell" and inventory > 0:
        return "sell", 1
    if rating == "Underweight" and inventory > 0:
        return "sell", 0.5
    return None, 0
