"""Local hybrid RAG store for Harbor: SQLite FTS5 (CJK bigram BM25) + sqlite-vec cosine search.

Strictly read-only research knowledge base. Never stores model or exchange credentials on disk
and never triggers broker execution.
"""
import base64
import hashlib
import io
import json
import math
import os
import re
import sqlite3
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB raw file cap
MAX_EXTRACTED_CHARS = 500_000
MAX_CHUNKS_PER_DOC = 800
ALLOWED_EXTENSIONS = {".md", ".markdown", ".txt", ".csv", ".pdf"}
EMBEDDING_PROVIDERS = {
    "openai": "https://api.openai.com/v1",
    "qwen-cn": "https://dashscope.aliyuncs.com/compatible-mode/v1",
    "glm-cn": "https://open.bigmodel.cn/api/paas/v4",
    "deepseek": "https://api.deepseek.com/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "openai_compatible": "",
    "ollama": "http://127.0.0.1:11434",
}
STOP_WORDS = {
    "的", "了", "在", "是", "我", "有", "和", "就", "不", "人", "都", "一", "一个", "上", "也",
    "很", "到", "说", "要", "去", "你", "会", "着", "没有", "看", "好", "自己", "这", "那",
    "什么", "怎么", "如何", "哪些", "可以", "是否", "一下", "结合", "请", "帮我", "分析",
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "have", "has",
    "what", "when", "where", "which", "how", "why", "into", "about", "your", "our",
}
REPORT_SECTION_TITLES = {
    "daily_crypto": "加密货币",
    "daily_gold": "黄金与 XAUT 背景",
    "daily_stocks": "美股市场",
    "daily_korea": "韩国股市",
    "daily_japan": "日本股市",
    "daily_china": "中国股市 · A 股",
    "daily_hk": "港股市场 · 恒生参考",
    "market_report": "技术面分析",
    "fundamentals_report": "基本面分析",
    "news_report": "新闻证据",
    "sentiment_report": "市场情绪",
    "research_bull_history": "多头观点",
    "research_bear_history": "空头观点",
    "investment_plan": "研究经理总结",
    "trader_investment_plan": "交易员评估",
    "risk_aggressive_history": "进取风险评估",
    "risk_conservative_history": "保守风险评估",
    "risk_neutral_history": "中性风险评估",
    "final_trade_decision": "组合经理综合裁决",
}

DEMO_DOCUMENTS = [
    {
        "external_id": "demo:risk-discipline-v1",
        "title": "Harbor 交易风控与仓位纪律手册（示范资料）",
        "symbol": "",
        "market": "all",
        "filename": "harbor-risk-discipline.md",
        "content": """# Harbor 交易风控与仓位纪律手册

> 本文为 Harbor RAG 知识库内置示范资料，仅用于教学演示与策略复盘参考，不构成任何投资建议。

## 1. 仓位与风险上限原则
- 单笔交易名义敞口应严格受限于账户预设的单笔上限，永续合约按总名义价值（数量 × 面值 × 价格）核算，而非仅按保证金计算。
- 单品种持仓上限包含平台已有现货余额或逐仓合约仓位，严禁在已有未核对订单（submitting / unknown）时重复下单。
- 日累计委托上限按 UTC 自然日保守统计，买卖双方委托均计入，撤单或部分成交不退还当日额度。

## 2. 止损与结构失效条件
- 任何多头入场计划必须同时定义明确的价格失效位（Invalidation Level），而非仅凭主观情绪加仓。
- 当价格以实体 K 线收盘有效跌破关键支撑位或前低结构，且伴随成交量放大时，原多头假设视为失效，应优先减仓或退出。
- 对高波动加密资产（如 BTC-USDT、ETH-USDT、SOL-USDT），在重要宏观数据（CPI、FOMC 利率决议）公布前后应主动缩减杠杆并提高滑点保护意识。

## 3. 执行隔离与复盘纪律
- 每日资讯、标的专项研报和 AI 决策追问仅用于研究与证据核对，不具备直接下单权限；真实执行必须经过独立预览、限价 IOC 校验与人工确认。
- 每次复盘需区分「数据缺失（DATA_UNAVAILABLE）」与「基本面利空」，严禁依据未核实标题或猜测数据做出仓位调整。
""",
    },
    {
        "external_id": "demo:technical-fib-guide-v1",
        "title": "多周期技术分析与斐波那契实战口径（示范资料）",
        "symbol": "BTC-USDT",
        "market": "crypto",
        "filename": "technical-fibonacci-playbook.md",
        "content": """# 多周期技术分析与斐波那契实战口径

> 本文为 Harbor RAG 知识库内置示范资料，归纳图表常用技术指标与画线验证口径。

## 1. 均线系统（MA 10 / 60 / 120 / 256）
- MA10 反映短线动量与回踩节奏；MA60 常作为中期趋势强弱分界线；MA120 与 MA256 代表长周期结构支撑或压力带。
- 多头健康排列特征：价格位于 MA60 上方，MA10 向上发散且回调在 MA10–MA60 区间缩量企稳；若收盘连续跌破 MA60 且均线拐头向下，则短中期趋势转弱。
- 均线属于滞后指标，在震荡横盘区间容易频繁金叉死叉，需结合成交量（VOL）与真实波幅（ATR）过滤假信号。

## 2. 斐波那契回撤关键位（0.382 / 0.5 / 0.618 / 0.786）
- 在一轮明确波段上涨后，0.382 回撤位属于强势整理区，0.5 与 0.618 黄金分割区是最受关注的机构共振回踩区间。
- 0.786 回撤位通常视为趋势结构的最后防线：若 K 线收盘有效击穿 0.786 且无法在 1–2 根 K 线内迅速收回，往往意味着原波段上涨结构遭到破坏，需警惕回测 1.0 起点甚至破位风险。
- 单独的斐波那契水平线不构成入场依据，应优先寻找「斐波那契关键位 + 前期密集成交区 + 趋势线 / MA60」的多重共振，并观察下影线承接或 RSI 底背离。

## 3. 趋势线与假突破识别
- 有效趋势线至少需要 2 个清晰波段低点（或高点）锚定，第 3 次触及时的反应最能验证其市场共识强度。
- 识别假突破的核心检查：突破发生时成交量是否显著高于 10 周期均量、收盘价是否稳居趋势线外侧、以及随后回踩是否守住突破口。
""",
    },
    {
        "external_id": "demo:cross-market-macro-v1",
        "title": "跨市场宏观联动与多资产观察框架（示范资料）",
        "symbol": "NVDA",
        "market": "us",
        "filename": "cross-market-macro-framework.md",
        "content": """# 跨市场宏观联动与多资产观察框架

> 本文为 Harbor RAG 知识库内置示范资料，用于辅助理解美股、A 股、黄金与加密资产的宏观联动背景。

## 1. 流动性与美债收益率传导
- 美国实际利率（10 年期 TIPS 收益率）与美元指数（DXY）是跨市场风险资产定价的重要锚：实际利率上行往往压制长久期成长股（如纳斯达克科技股、NVDA）与无息资产黄金（GC=F / XAUT-USDT）的估值弹性。
- 美联储通胀数据（CPI / PCE）超预期回落、市场升温降息预期时，流动性敏感型资产（BTC、科技成长 ETF QQQ）通常率先反映风险偏好改善。

## 2. 黄金产品口径区分
- COMEX 黄金期货（GC=F）反映期货市场定价，受展期与交易所交易时段影响；XAUT-USDT 是链上黄金代币，7×24 小时在加密交易所撮合，可能出现短时溢价或流动性差异；伦敦现货黄金（XAU-USD）为场外现货报价。
- 跨市场分析时不得将期货或代币价格直接冒充现货金银价格，应始终标注具体交易标的与数据源时间。

## 3. 美股与 A 股研究的数据边界
- 股票标的（如美股 NVDA、AAPL，A 股 600519.SS 贵州茅台、300750.SZ 宁德时代）的分析需结合公司财报（营收增速、毛利率、现金流与资本开支指引）以及估值分位；而加密货币与商品期货不适用上市公司财报口径。
- 公开免费股票行情可能存在延迟、休市静止以及未复权导致的除权跳空，在解读日线与小时线形态前务必核对来源时间戳与复权说明。
""",
    },
    {
        "external_id": "demo:cn-hk-rules-v1",
        "title": "中国 A 股与港股交易制度与本土化投研口径（TradingAgents-CN 示范资料）",
        "symbol": "600519.SS",
        "market": "cn",
        "filename": "cn-hk-trading-rules.md",
        "content": """# 中国 A 股与港股交易制度与本土化投研口径

> 本文为 Harbor 融合 TradingAgents-CN 本土化理念整理的示范资料，涵盖 A 股与港股核心交易机制与研究要点。

## 1. A 股分板块涨跌停与 T+1 制度
- A 股全面实行 **T+1 交收制度**（当日买入次一交易日方可卖出），短线决策必须充分评估隔夜政策、财报公告与外盘波动风险，不能假设日内随时止损。
- 不同板块涨跌停幅度不同：**沪深主板 ±10%**（ST/*ST 股 ±5%）、**科创板（688xxx）与创业板（300/301xxx）±20%**、**北交所（8/4/92xxxx）±30%**。
- 涨停封板与跌停封板会导致流动性骤降，缩量一字板往往无法成交，放量炸板（盘中触及涨停后回落）通常代表筹码分歧加剧，需结合换手率与量比审慎评估。

## 2. 复权处理对技术指标的影响
- A 股上市公司分红送转频繁，不复权 K 线在除权日会出现大幅向下跳空，导致 MA10/60/120/256、MACD、BOLL 与斐波那契画线严重失真。
- 进行中长期趋势与均线分析时应优先采用 **前复权（QFQ）** 行情（Harbor 对 A 股与港股默认优先拉取东方财富前复权数据，异常时回退 Yahoo 并明确标注未复权口径）。

## 3. 港股（HKEX）制度与南向资金特征
- 港股实行 **T+0 回转交易** 且 **无涨跌停限制**（仅受市场波动调节机制 VCM 约束），以港币（HKD）计价，交易时段为 09:30–12:00 / 13:00–16:00。
- 腾讯（0700.HK）、阿里巴巴（9988.HK）、美团（3690.HK）、小米（1810.HK）、中芯国际（0981.HK）等港股核心标的既受内地基本面与南向港股通资金流影响，又受美元利率与离岸流动性定价，分析时需兼顾两地宏观变量。
""",
    },
]


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("Embedding 接口发生跳转，已停止请求；请检查 API 基地址")


def tokenize_for_fts(text):
    """Build CJK-bigram + alphanumeric tokens so SQLite FTS5 retrieves Chinese and tickers accurately."""
    if not text:
        return ""
    tokens = []
    # Alphanumeric / ticker tokens (e.g., btc, usdt, nvda, 600519, 0.618, ma60)
    for m in re.finditer(r"[a-z0-9]+(?:[._=-][a-z0-9]+)*", text.lower()):
        tok = m.group(0)
        tokens.append(tok)
        if any(sep in tok for sep in (".", "-", "_", "=")):
            for part in re.split(r"[._=-]+", tok):
                if part:
                    tokens.append(part)
    # Chinese character runs -> overlapping bigrams (+ single char if length 1)
    for m in re.finditer(r"[\u4e00-\u9fff]+", text):
        run = m.group(0)
        if len(run) == 1:
            tokens.append(run)
        else:
            for i in range(len(run) - 1):
                tokens.append(run[i : i + 2])
    return " ".join(tokens)


def extract_query_terms(query):
    """Extract deduplicated FTS query tokens and display highlight terms."""
    fts_tokens = []
    seen = set()
    for tok in tokenize_for_fts(query).split():
        clean = tok.replace('"', "").strip()
        if not clean or clean in STOP_WORDS or clean in seen:
            continue
        seen.add(clean)
        fts_tokens.append(clean)
        if len(fts_tokens) >= 32:
            break
    if not fts_tokens:
        # Fallback if query consisted entirely of stop words
        for tok in tokenize_for_fts(query).split():
            clean = tok.replace('"', "").strip()
            if clean and clean not in seen:
                seen.add(clean)
                fts_tokens.append(clean)
                if len(fts_tokens) >= 16:
                    break
    # Human-readable highlight phrases (ASCII terms + Chinese phrases >= 2 chars)
    display_terms = []
    seen_disp = set()
    for m in re.finditer(r"[A-Za-z0-9][A-Za-z0-9._=-]{1,24}|[\u4e00-\u9fff]{2,12}", query):
        w = m.group(0).strip()
        low = w.lower()
        if low in STOP_WORDS or low in seen_disp:
            continue
        seen_disp.add(low)
        display_terms.append(w)
    # Also include CJK bigrams for partial highlighting if long Chinese clause didn't match verbatim
    for t in fts_tokens:
        if len(t) >= 2 and t not in seen_disp:
            seen_disp.add(t)
            display_terms.append(t)
    return fts_tokens, display_terms[:24]


def _decode_text_bytes(raw_bytes):
    for enc in ("utf-8-sig", "utf-8", "gb18030"):
        try:
            return raw_bytes.decode(enc)
        except UnicodeDecodeError:
            continue
    raise ValueError("文本文件编码无法识别，请转换为 UTF-8 编码后上传")


def extract_pdf_pages(raw_bytes):
    """Extract per-page text from PDF bytes using pypdf when installed, else macOS native PDFKit."""
    if not raw_bytes.startswith(b"%PDF"):
        raise ValueError("文件头部不是有效的 PDF 格式")
    # 1. Optional pypdf if installed in runtime
    try:
        from pypdf import PdfReader  # type: ignore

        reader = PdfReader(io.BytesIO(raw_bytes))
        pages = []
        for idx, page in enumerate(reader.pages, start=1):
            txt = (page.extract_text() or "").strip()
            if txt:
                pages.append((idx, txt))
        if pages:
            return pages
    except ImportError:
        pass
    except Exception:
        pass

    # 2. macOS native PDFKit via JXA (zero external Python dependencies)
    if sys.platform == "darwin":
        tmp_path = None
        try:
            fd, tmp_path = tempfile.mkstemp(prefix="harbor_rag_", suffix=".pdf")
            os.chmod(tmp_path, 0o600)
            with os.fdopen(fd, "wb") as f:
                f.write(raw_bytes)
            jxa = (
                "ObjC.import('Foundation'); ObjC.import('PDFKit');"
                "var args = $.NSProcessInfo.processInfo.arguments;"
                "var path = ObjC.unwrap(args.objectAtIndex(args.count - 1));"
                "var url = $.NSURL.fileURLWithPath(path);"
                "var doc = $.PDFDocument.alloc.initWithURL(url);"
                "var out = [];"
                "if (doc && !doc.isNil()) {"
                "  var n = doc.pageCount;"
                "  for (var i = 0; i < n; i++) {"
                "    var p = doc.pageAtIndex(i);"
                "    var s = p && !p.isNil() ? ObjC.unwrap(p.string) : '';"
                "    if (s && s.trim()) out.push({page: i + 1, text: s});"
                "  }"
                "}"
                "JSON.stringify(out);"
            )
            proc = subprocess.run(
                ["/usr/bin/osascript", "-l", "JavaScript", "-e", jxa, tmp_path],
                capture_output=True,
                text=True,
                timeout=30,
                check=False,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                parsed = json.loads(proc.stdout.strip())
                pages = [(int(item["page"]), str(item["text"]).strip()) for item in parsed if str(item.get("text", "")).strip()]
                if pages:
                    return pages
        except Exception:
            pass
        finally:
            if tmp_path:
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass

    raise ValueError("PDF 未提取到可选文字（可能是纯图片扫描件或当前平台缺少 pypdf），请上传文字版 PDF 或 Markdown/TXT")


def split_text_windows(text, max_chars=520, overlap=80):
    """Split text along paragraph/sentence boundaries with controlled sliding overlap."""
    cleaned = re.sub(r"\r\n?", "\n", str(text or "")).strip()
    if not cleaned:
        return []
    if len(cleaned) <= max_chars:
        return [cleaned]
    chunks = []
    start = 0
    n = len(cleaned)
    while start < n and len(chunks) < MAX_CHUNKS_PER_DOC:
        end = min(n, start + max_chars)
        if end < n:
            window = cleaned[start:end]
            # Prefer breaking on double newline, single newline, or sentence punctuation in the last 40%
            min_cut = int(max_chars * 0.45)
            cut = -1
            for sep in ("\n\n", "\n", "。", "！", "？", "；", ". ", "! ", "? "):
                pos = window.rfind(sep)
                if pos >= min_cut:
                    cut = pos + len(sep)
                    break
            if cut > 0:
                end = start + cut
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= n:
            break
        start = max(start + 1, end - overlap)
    return chunks


def chunk_markdown(text, default_section="正文", max_chars=520, overlap=80):
    """Split Markdown/TXT preserving heading hierarchy as section metadata."""
    cleaned = re.sub(r"\r\n?", "\n", str(text or "")).strip()
    if not cleaned:
        return []
    sections = []
    heading_stack = []
    current_lines = []
    current_section = default_section
    for line in cleaned.split("\n"):
        m = re.match(r"^(#{1,4})\s+(.+?)\s*$", line)
        if m:
            body = "\n".join(current_lines).strip()
            if body:
                sections.append((current_section, body))
            level = len(m.group(1))
            title = m.group(2).strip("# ").strip()
            heading_stack = [h for h in heading_stack if h[0] < level]
            heading_stack.append((level, title))
            current_section = " / ".join(h[1] for h in heading_stack)
            current_lines = []
        else:
            current_lines.append(line)
    tail = "\n".join(current_lines).strip()
    if tail:
        sections.append((current_section, tail))

    out = []
    for section, body in sections:
        for piece in split_text_windows(body, max_chars=max_chars, overlap=overlap):
            out.append({"section": section[:140], "page": None, "content": piece})
            if len(out) >= MAX_CHUNKS_PER_DOC:
                return out
    return out


def chunk_pdf_pages(pages, max_chars=560, overlap=80):
    """Chunk extracted PDF pages while preserving exact page number metadata."""
    out = []
    for page_num, text in pages:
        for piece in split_text_windows(text, max_chars=max_chars, overlap=overlap):
            out.append({"section": f"第 {page_num} 页", "page": int(page_num), "content": piece})
            if len(out) >= MAX_CHUNKS_PER_DOC:
                return out
    return out


def _normalize_vector(vec):
    vals = [float(x) for x in vec]
    if not vals or any(not math.isfinite(x) for x in vals):
        raise ValueError("向量包含非法数值")
    norm = math.sqrt(sum(x * x for x in vals))
    if norm <= 1e-12:
        raise ValueError("向量范数为零")
    return [x / norm for x in vals]


def _pack_vector(vec):
    return struct.pack(f"{len(vec)}f", *vec)


def _request_embeddings_http(cfg, texts):
    """Call OpenAI-compatible /embeddings or Ollama /api/embed endpoint. Never leaks API keys."""
    provider = cfg["provider"]
    model = cfg["model"]
    endpoint = (cfg.get("endpoint") or EMBEDDING_PROVIDERS.get(provider, "")).rstrip("/")
    key = cfg.get("key", "")
    if not endpoint:
        raise ValueError("请填写 Embedding API 基地址")

    headers = {"Content-Type": "application/json", "User-Agent": "HarborRAG/1.0"}
    if provider == "ollama":
        url = endpoint + ("/api/embed" if not endpoint.endswith("/api/embed") else "")
        body = json.dumps({"model": model, "input": texts}).encode("utf-8")
        try:
            req = urllib.request.Request(url, data=body, headers=headers, method="POST")
            with urllib.request.build_opener(_NoRedirect()).open(req, timeout=25) as resp:
                data = json.loads(resp.read(16_000_000))
            if isinstance(data.get("embeddings"), list) and len(data["embeddings"]) == len(texts):
                return [_normalize_vector(v) for v in data["embeddings"]]
        except urllib.error.HTTPError as exc:
            if exc.code != 404:
                raise ValueError(f"Ollama Embedding 请求失败（HTTP {exc.code}）")
        # Fallback to older Ollama /api/embeddings single-prompt endpoint
        vectors = []
        single_url = endpoint + "/api/embeddings"
        for text in texts:
            req = urllib.request.Request(
                single_url,
                data=json.dumps({"model": model, "prompt": text}).encode("utf-8"),
                headers=headers,
                method="POST",
            )
            with urllib.request.build_opener(_NoRedirect()).open(req, timeout=25) as resp:
                data = json.loads(resp.read(8_000_000))
            if not isinstance(data.get("embedding"), list):
                raise ValueError("Ollama 返回的向量格式无效")
            vectors.append(_normalize_vector(data["embedding"]))
        return vectors

    if key:
        headers["Authorization"] = f"Bearer {key}"
    url = endpoint if endpoint.endswith("/embeddings") else endpoint + "/embeddings"
    payload = json.dumps({"model": model, "input": texts}).encode("utf-8")
    try:
        req = urllib.request.Request(url, data=payload, headers=headers, method="POST")
        with urllib.request.build_opener(_NoRedirect()).open(req, timeout=25) as resp:
            data = json.loads(resp.read(16_000_000))
    except urllib.error.HTTPError as exc:
        raise ValueError(f"Embedding 接口返回 HTTP {exc.code}，请检查模型名、地址与密钥")
    except (urllib.error.URLError, TimeoutError, OSError):
        raise ValueError("Embedding 接口连接失败或超时，将自动降级为关键词检索")
    except ValueError:
        raise ValueError("Embedding 响应无法解析")

    items = data.get("data")
    if not isinstance(items, list) or len(items) != len(texts):
        raise ValueError("Embedding 返回数量与请求不匹配")
    items = sorted(items, key=lambda x: int(x.get("index", 0)))
    return [_normalize_vector(item["embedding"]) for item in items]


class RAGStore:
    """Thread-safe local hybrid knowledge base (SQLite FTS5 + sqlite-vec)."""

    def __init__(self, data_dir, embed_fn=None):
        self.data_dir = Path(data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.db_path = self.data_dir / "rag.sqlite3"
        self.lock = threading.RLock()
        self.db = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        try:
            os.chmod(self.db_path, 0o600)
        except OSError:
            pass
        self.vec_available = False
        self.vec_version = ""
        try:
            import sqlite_vec  # type: ignore

            self.db.enable_load_extension(True)
            sqlite_vec.load(self.db)
            self.db.enable_load_extension(False)
            self.vec_version = str(self.db.execute("SELECT vec_version()").fetchone()[0])
            self.vec_available = True
        except Exception:
            self.vec_available = False
        self._embed_fn = embed_fn
        self._embedding_cfg = None
        self._init_schema()

    def close(self):
        with self.lock:
            try:
                self.db.close()
            except Exception:
                pass

    def _init_schema(self):
        with self.lock:
            self.db.executescript(
                """
                PRAGMA foreign_keys = ON;
                CREATE TABLE IF NOT EXISTS meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS documents (
                    id TEXT PRIMARY KEY,
                    external_id TEXT UNIQUE,
                    title TEXT NOT NULL,
                    source_type TEXT NOT NULL,
                    symbol TEXT NOT NULL DEFAULT '',
                    market TEXT NOT NULL DEFAULT 'all',
                    filename TEXT NOT NULL DEFAULT '',
                    content_hash TEXT NOT NULL,
                    char_count INTEGER NOT NULL DEFAULT 0,
                    chunk_count INTEGER NOT NULL DEFAULT 0,
                    page_count INTEGER DEFAULT NULL,
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS chunks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    doc_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                    chunk_index INTEGER NOT NULL,
                    section TEXT NOT NULL DEFAULT '',
                    page INTEGER DEFAULT NULL,
                    content TEXT NOT NULL,
                    fts_tokens TEXT NOT NULL,
                    char_count INTEGER NOT NULL DEFAULT 0,
                    has_vector INTEGER NOT NULL DEFAULT 0
                );
                CREATE INDEX IF NOT EXISTS idx_chunks_doc ON chunks(doc_id);
                CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
                    fts_tokens,
                    content='chunks',
                    content_rowid='id',
                    tokenize='unicode61 remove_diacritics 0'
                );
                """
            )
            self.db.commit()

    def _get_meta(self, key, default=None):
        row = self.db.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
        return json.loads(row[0]) if row else default

    def _set_meta(self, key, value):
        self.db.execute("INSERT OR REPLACE INTO meta(key, value) VALUES (?, ?)", (key, json.dumps(value)))

    def _vec_table_exists(self):
        row = self.db.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='chunks_vec'"
        ).fetchone()
        return row is not None

    def _ensure_vec_table(self, dim, model_signature):
        if not self.vec_available:
            return False
        current = self._get_meta("vec_schema")
        if current and current.get("dim") == dim and current.get("signature") == model_signature and self._vec_table_exists():
            return True
        # Dimension or embedding model changed -> safely recreate vector index without losing text/FTS
        self.db.execute("DROP TABLE IF EXISTS chunks_vec")
        self.db.execute("UPDATE chunks SET has_vector = 0")
        self.db.execute(
            f"CREATE VIRTUAL TABLE chunks_vec USING vec0(chunk_id INTEGER PRIMARY KEY, embedding float[{int(dim)}] distance_metric=cosine)"
        )
        self._set_meta("vec_schema", {"dim": int(dim), "signature": model_signature})
        self.db.commit()
        return True

    def _embedding_signature(self):
        if not self._embedding_cfg:
            return ""
        return f"{self._embedding_cfg['provider']}:{self._embedding_cfg['model']}"

    def configure_embedding(self, data):
        """Store embedding configuration in memory only; never persist keys to SQLite."""
        with self.lock:
            if data.get("clear") is True:
                self._embedding_cfg = None
                return self.status()
            provider = str(data.get("provider", "")).strip().lower()
            if provider not in EMBEDDING_PROVIDERS:
                raise ValueError("请选择支持的 Embedding 服务商")
            model = str(data.get("model", "")).strip()
            if not model or len(model) > 120:
                raise ValueError("请填写有效的 Embedding 模型名称")
            endpoint = str(data.get("endpoint", "")).strip().rstrip("/")
            if endpoint:
                u = urllib.parse.urlparse(endpoint)
                local = u.scheme == "http" and u.hostname in ("127.0.0.1", "localhost")
                if (u.scheme != "https" and not local) or not u.hostname or u.username or u.password or u.query or u.fragment:
                    raise ValueError("Embedding 基地址需使用 HTTPS，本机 Ollama 允许 localhost HTTP")
            elif provider == "openai_compatible":
                raise ValueError("自定义兼容接口必须填写 HTTPS 基地址")
            key = str(data.get("key", "")).strip()
            if provider != "ollama" and not key:
                raise ValueError("请填写 Embedding API Key（或勾选复用当前模型密钥）")
            self._embedding_cfg = {
                "provider": provider,
                "model": model,
                "endpoint": endpoint,
                "key": key,
            }
            return self.status()

    def clear_embedding(self):
        with self.lock:
            self._embedding_cfg = None

    def _call_embed(self, texts):
        if not texts:
            return []
        if self._embed_fn is not None:
            return [_normalize_vector(v) for v in self._embed_fn(texts)]
        if not self._embedding_cfg:
            raise ValueError("未配置 Embedding 服务")
        return _request_embeddings_http(self._embedding_cfg, texts)

    def _embed_chunk_rows(self, rows):
        """Attempt to vectorize given [(chunk_id, text)] pairs. Non-fatal on network failure."""
        if not rows or not self.vec_available or (self._embed_fn is None and not self._embedding_cfg):
            return 0, ""
        signature = self._embedding_signature() or "custom-embed"
        indexed = 0
        try:
            provider = (self._embedding_cfg or {}).get("provider", "")
            batch_size = 10 if provider == "qwen-cn" else 16
            for i in range(0, len(rows), batch_size):
                batch = rows[i : i + batch_size]
                vecs = self._call_embed([text for _, text in batch])
                if not vecs:
                    continue
                dim = len(vecs[0])
                with self.lock:
                    self._ensure_vec_table(dim, signature)
                    for (cid, _), vec in zip(batch, vecs):
                        self.db.execute("DELETE FROM chunks_vec WHERE chunk_id = ?", (cid,))
                        self.db.execute(
                            "INSERT INTO chunks_vec(chunk_id, embedding) VALUES (?, ?)",
                            (cid, _pack_vector(vec)),
                        )
                        self.db.execute("UPDATE chunks SET has_vector = 1 WHERE id = ?", (cid,))
                        indexed += 1
                    self.db.commit()
            return indexed, ""
        except Exception as exc:
            return indexed, str(exc) if isinstance(exc, ValueError) else "向量化失败，已保留关键词检索索引"

    def reindex_vectors(self):
        """Vectorize all unindexed chunks (or rebuild if embedding model changed)."""
        if not self.vec_available:
            raise ValueError("当前运行环境未启用 sqlite-vec 扩展")
        if self._embed_fn is None and not self._embedding_cfg:
            raise ValueError("请先配置 Embedding 模型，再构建向量索引")
        signature = self._embedding_signature() or "custom-embed"
        with self.lock:
            current = self._get_meta("vec_schema")
            if current and current.get("signature") != signature:
                self.db.execute("UPDATE chunks SET has_vector = 0")
                self.db.commit()
            rows = [
                (r["id"], r["content"])
                for r in self.db.execute("SELECT id, content FROM chunks WHERE has_vector = 0 ORDER BY id")
            ]
        if not rows:
            return {"indexed": 0, "warning": "", "status": self.status()}
        indexed, warning = self._embed_chunk_rows(rows)
        return {"indexed": indexed, "warning": warning, "status": self.status()}

    def status(self):
        with self.lock:
            doc_count = self.db.execute("SELECT COUNT(*) FROM documents").fetchone()[0]
            chunk_count = self.db.execute("SELECT COUNT(*) FROM chunks").fetchone()[0]
            vec_count = self.db.execute("SELECT COUNT(*) FROM chunks WHERE has_vector = 1").fetchone()[0]
            by_source = {
                r["source_type"]: r["cnt"]
                for r in self.db.execute("SELECT source_type, COUNT(*) AS cnt FROM documents GROUP BY source_type")
            }
            vec_schema = self._get_meta("vec_schema") or {}
            embed_ready = bool(self.vec_available and (self._embedding_cfg or self._embed_fn is not None))
            sig = self._embedding_signature() or ("custom-embed" if self._embed_fn is not None else "")
            hybrid_ready = bool(embed_ready and vec_count > 0 and vec_schema.get("signature") == sig)
            return {
                "documents": doc_count,
                "chunks": chunk_count,
                "vectorizedChunks": vec_count,
                "vectorCoverage": round(vec_count / chunk_count, 3) if chunk_count else 0.0,
                "bySource": by_source,
                "vecAvailable": self.vec_available,
                "vecVersion": self.vec_version,
                "vecDim": vec_schema.get("dim"),
                "embeddingConfigured": bool(self._embedding_cfg),
                "embeddingProvider": (self._embedding_cfg or {}).get("provider", ""),
                "embeddingModel": (self._embedding_cfg or {}).get("model", ""),
                "retrievalMode": "hybrid" if hybrid_ready else "keyword_fallback",
                "modeLabel": "Hybrid (sqlite-vec + FTS5)" if hybrid_ready else "Keyword Fallback (SQLite FTS5 BM25)",
            }

    def list_documents(self, source_type="", query=""):
        with self.lock:
            sql = "SELECT * FROM documents"
            clauses, params = [], []
            if source_type and source_type != "all":
                clauses.append("source_type = ?")
                params.append(source_type)
            if query.strip():
                like = f"%{query.strip()}%"
                clauses.append("(title LIKE ? OR symbol LIKE ? OR filename LIKE ?)")
                params.extend([like, like, like])
            if clauses:
                sql += " WHERE " + " AND ".join(clauses)
            sql += " ORDER BY updated_at DESC, created_at DESC LIMIT 200"
            rows = [dict(r) for r in self.db.execute(sql, params)]
            vec_counts = {
                r["doc_id"]: r["cnt"]
                for r in self.db.execute("SELECT doc_id, COUNT(*) AS cnt FROM chunks WHERE has_vector = 1 GROUP BY doc_id")
            }
            for row in rows:
                row["vectorizedChunks"] = vec_counts.get(row["id"], 0)
            return rows

    def get_document(self, doc_id):
        with self.lock:
            doc = self.db.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
            if not doc:
                raise ValueError("知识库文档不存在")
            chunks = [
                {
                    "id": r["id"],
                    "chunkIndex": r["chunk_index"],
                    "section": r["section"],
                    "page": r["page"],
                    "content": r["content"],
                    "charCount": r["char_count"],
                    "hasVector": bool(r["has_vector"]),
                }
                for r in self.db.execute(
                    "SELECT id, chunk_index, section, page, content, char_count, has_vector "
                    "FROM chunks WHERE doc_id = ? ORDER BY chunk_index ASC",
                    (doc_id,),
                )
            ]
            out = dict(doc)
            out["chunks"] = chunks
            return out

    def delete_document(self, doc_id):
        with self.lock:
            doc = self.db.execute("SELECT id FROM documents WHERE id = ?", (doc_id,)).fetchone()
            if not doc:
                raise ValueError("知识库文档不存在")
            chunk_rows = self.db.execute("SELECT id, fts_tokens FROM chunks WHERE doc_id = ?", (doc_id,)).fetchall()
            has_vec = self.vec_available and self._vec_table_exists()
            for row in chunk_rows:
                self.db.execute(
                    "INSERT INTO chunks_fts(chunks_fts, rowid, fts_tokens) VALUES ('delete', ?, ?)",
                    (row["id"], row["fts_tokens"]),
                )
                if has_vec:
                    self.db.execute("DELETE FROM chunks_vec WHERE chunk_id = ?", (row["id"],))
            self.db.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
            self.db.commit()
            return {"deleted": doc_id, "status": self.status()}

    def _upsert_chunks(self, *, title, source_type, chunks, symbol="", market="all", filename="", external_id=None, page_count=None):
        if not chunks:
            raise ValueError("文档内容为空，无法建立索引")
        title = str(title or filename or "未命名文档").strip()[:160]
        symbol = str(symbol or "").strip().upper()[:40]
        market = str(market or "all").strip().lower()
        if market not in ("all", "crypto", "us", "cn", "hk", "commodity"):
            market = "all"
        joined = "\n".join(c["content"] for c in chunks)
        if len(joined) > MAX_EXTRACTED_CHARS:
            raise ValueError(f"提取文本超过单篇上限（{MAX_EXTRACTED_CHARS} 字符），请拆分后上传")
        content_hash = hashlib.sha256((title + "\n" + joined).encode("utf-8")).hexdigest()
        now = time.time()

        with self.lock:
            existing = None
            if external_id:
                existing = self.db.execute(
                    "SELECT id, content_hash FROM documents WHERE external_id = ?", (external_id,)
                ).fetchone()
            elif source_type == "upload":
                existing = self.db.execute(
                    "SELECT id, content_hash FROM documents WHERE source_type = 'upload' AND content_hash = ?",
                    (content_hash,),
                ).fetchone()
            if existing and existing["content_hash"] == content_hash:
                doc = dict(self.db.execute("SELECT * FROM documents WHERE id = ?", (existing["id"],)).fetchone())
                return {"document": doc, "skipped": True, "vectorWarning": ""}
            if existing:
                self.delete_document(existing["id"])

            doc_id = uuid.uuid4().hex
            self.db.execute(
                """
                INSERT INTO documents(id, external_id, title, source_type, symbol, market, filename,
                                      content_hash, char_count, chunk_count, page_count, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    doc_id,
                    external_id,
                    title,
                    source_type,
                    symbol,
                    market,
                    str(filename or "")[:160],
                    content_hash,
                    len(joined),
                    len(chunks),
                    page_count,
                    now,
                    now,
                ),
            )
            inserted = []
            for idx, item in enumerate(chunks):
                content = item["content"].strip()
                section = str(item.get("section") or "")[:140]
                page = item.get("page")
                fts_tokens = tokenize_for_fts(f"{title} {symbol} {section} {content}")
                cur = self.db.execute(
                    """
                    INSERT INTO chunks(doc_id, chunk_index, section, page, content, fts_tokens, char_count, has_vector)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 0)
                    """,
                    (doc_id, idx, section, page, content, fts_tokens, len(content)),
                )
                cid = cur.lastrowid
                self.db.execute("INSERT INTO chunks_fts(rowid, fts_tokens) VALUES (?, ?)", (cid, fts_tokens))
                inserted.append((cid, f"{title} · {section}\n{content}" if section else f"{title}\n{content}"))
            self.db.commit()

        _, vec_warning = self._embed_chunk_rows(inserted)
        with self.lock:
            doc = dict(self.db.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone())
            vec_cnt = self.db.execute("SELECT COUNT(*) FROM chunks WHERE doc_id = ? AND has_vector = 1", (doc_id,)).fetchone()[0]
            doc["vectorizedChunks"] = vec_cnt
        return {"document": doc, "skipped": False, "vectorWarning": vec_warning}

    def ingest_upload(self, data):
        """Ingest uploaded PDF/MD/TXT (base64 or plain text)."""
        filename = str(data.get("filename") or "").strip()
        title = str(data.get("title") or "").strip()
        symbol = str(data.get("symbol") or "").strip()
        market = str(data.get("market") or "all").strip()
        raw_text = data.get("content")
        content_b64 = data.get("contentBase64")

        ext = Path(filename).suffix.lower() if filename else ".md"
        if ext not in ALLOWED_EXTENSIONS:
            raise ValueError("仅支持上传 PDF、Markdown (.md)、TXT 或 CSV 文件")

        page_count = None
        if content_b64 is not None:
            if not isinstance(content_b64, str) or not content_b64.strip():
                raise ValueError("上传文件内容为空")
            if len(content_b64) > int(MAX_UPLOAD_BYTES * 1.4):
                raise ValueError("上传文件超过 10MB 大小限制")
            try:
                raw_bytes = base64.b64decode(content_b64, validate=True)
            except Exception:
                raise ValueError("上传文件 Base64 编码无效")
            if not raw_bytes or len(raw_bytes) > MAX_UPLOAD_BYTES:
                raise ValueError("上传文件大小需在 1 字节至 10MB 之间")
            if ext == ".pdf":
                pages = extract_pdf_pages(raw_bytes)
                page_count = len(pages)
                chunks = chunk_pdf_pages(pages)
            else:
                text = _decode_text_bytes(raw_bytes)
                chunks = chunk_markdown(text, default_section=Path(filename).stem if filename else "正文")
        elif isinstance(raw_text, str) and raw_text.strip():
            if len(raw_text.encode("utf-8")) > MAX_UPLOAD_BYTES:
                raise ValueError("文本内容超过 10MB 大小限制")
            chunks = chunk_markdown(raw_text, default_section=title or "正文")
        else:
            raise ValueError("请提供上传文件或文档正文")

        final_title = title or (Path(filename).stem if filename else "手动上传文档")
        result = self._upsert_chunks(
            title=final_title,
            source_type="upload",
            chunks=chunks,
            symbol=symbol,
            market=market,
            filename=filename or (final_title + ".md"),
            page_count=page_count,
        )
        result["status"] = self.status()
        return result

    def ingest_research_job(self, job):
        """Index a completed Harbor daily briefing or symbol specialist report idempotently."""
        if not isinstance(job, dict) or job.get("status") != "complete":
            return None
        source = job.get("source")
        if source not in ("briefing", "symbol"):
            return None
        reports = job.get("reports") or {}
        if not isinstance(reports, dict) or not any(isinstance(v, str) and v.strip() for v in reports.values()):
            return None
        jid = str(job.get("id") or "").strip()
        if not jid:
            return None
        date_label = str(job.get("date") or "")
        if source == "briefing":
            title = f"{date_label} 每日资讯" if date_label else f"每日资讯 {jid[:8]}"
            symbol = ""
            market = "all"
            source_type = "briefing"
        else:
            inst = str(job.get("inst") or "")
            title = f"{inst} 专项研报（{date_label}）" if date_label else f"{inst} 专项研报"
            symbol = inst
            market = str(job.get("market") or "all")
            source_type = "symbol_report"

        parts = [f"# {title}"]
        if job.get("rating"):
            parts.append(f"研究评级：{job['rating']}")
        for key, text in reports.items():
            if not isinstance(text, str) or not text.strip():
                continue
            sec_title = REPORT_SECTION_TITLES.get(key, key)
            parts.append(f"\n## {sec_title}\n{text.strip()}")
        combined = "\n\n".join(parts)
        chunks = chunk_markdown(combined, default_section=title)
        if not chunks:
            return None
        return self._upsert_chunks(
            title=title,
            source_type=source_type,
            chunks=chunks,
            symbol=symbol,
            market=market,
            filename=f"{jid}.md",
            external_id=f"research:{jid}",
        )

    def sync_research_history(self, research_root):
        """Scan Harbor's local research archive and index all completed briefings & symbol reports."""
        root = Path(research_root)
        added, skipped, warnings = 0, 0, []
        if root.is_dir():
            files = sorted(root.glob("*/shell-result.json"), key=lambda p: p.stat().st_mtime, reverse=True)
            for path in files[:100]:
                try:
                    job = json.loads(path.read_text(encoding="utf-8"))
                except (OSError, ValueError):
                    continue
                res = self.ingest_research_job(job)
                if not res:
                    continue
                if res["skipped"]:
                    skipped += 1
                else:
                    added += 1
                    if res.get("vectorWarning"):
                        warnings.append(res["vectorWarning"])
        return {
            "added": added,
            "skipped": skipped,
            "warnings": list(dict.fromkeys(warnings)),
            "status": self.status(),
        }

    def seed_demo_documents(self):
        """Idempotently load curated Chinese demonstration docs for classroom/capstone demos."""
        added, skipped, warnings = 0, 0, []
        for spec in DEMO_DOCUMENTS:
            chunks = chunk_markdown(spec["content"], default_section=spec["title"])
            res = self._upsert_chunks(
                title=spec["title"],
                source_type="demo",
                chunks=chunks,
                symbol=spec["symbol"],
                market=spec["market"],
                filename=spec["filename"],
                external_id=spec["external_id"],
            )
            if res["skipped"]:
                skipped += 1
            else:
                added += 1
                if res.get("vectorWarning"):
                    warnings.append(res["vectorWarning"])
        return {
            "added": added,
            "skipped": skipped,
            "warnings": list(dict.fromkeys(warnings)),
            "status": self.status(),
        }

    def search(self, query, *, top_k=5, symbol="", source_type=""):
        """Hybrid RRF retrieval (sqlite-vec + FTS5 BM25) with transparent fallback to FTS5."""
        q = str(query or "").strip()
        if not q or len(q) > 2000:
            raise ValueError("请输入 1–2000 字的检索内容")
        top_k = max(1, min(12, int(top_k or 5)))
        symbol_norm = str(symbol or "").strip().upper()
        source_filter = str(source_type or "").strip()
        if source_filter == "all":
            source_filter = ""

        fts_tokens, display_terms = extract_query_terms(q)
        pool_k = max(top_k * 4, 24)
        fts_ranks = {}
        fts_scores = {}

        with self.lock:
            total_chunks = max(1, self.db.execute("SELECT COUNT(*) FROM chunks").fetchone()[0])
            if fts_tokens:
                match_expr = " OR ".join(f'"{t}"' for t in fts_tokens)
                sql = """
                    SELECT chunks.id AS chunk_id, chunks.fts_tokens, documents.title, chunks.section
                    FROM chunks_fts
                    JOIN chunks ON chunks.id = chunks_fts.rowid
                    JOIN documents ON documents.id = chunks.doc_id
                    WHERE chunks_fts MATCH ?
                """
                params = [match_expr]
                if source_filter:
                    sql += " AND documents.source_type = ?"
                    params.append(source_filter)
                sql += " LIMIT ?"
                params.append(max(pool_k * 4, 120))
                try:
                    rows = self.db.execute(sql, params).fetchall()
                except sqlite3.OperationalError:
                    rows = []
                # Compute Lucene/BM25+ smoothed IDF (always positive even on tiny 1-5 doc corpora).
                if rows:
                    doc_freq = {}
                    row_token_sets = []
                    for row in rows:
                        tok_list = row["fts_tokens"].split()
                        tok_counts = {}
                        for tk in tok_list:
                            tok_counts[tk] = tok_counts.get(tk, 0) + 1
                        row_token_sets.append((int(row["chunk_id"]), tok_counts, len(tok_list), row["title"], row["section"]))
                        for qtok in fts_tokens:
                            if qtok in tok_counts:
                                doc_freq[qtok] = doc_freq.get(qtok, 0) + 1
                    avg_dl = sum(x[2] for x in row_token_sets) / max(1, len(row_token_sets))
                    k1, b_param = 1.2, 0.75
                    bm25_list = []
                    q_set = list(dict.fromkeys(fts_tokens))
                    max_possible = 0.0
                    for qtok in q_set:
                        df = doc_freq.get(qtok, 0)
                        if df > 0:
                            idf = math.log(1.0 + (total_chunks - df + 0.5) / (df + 0.5))
                            max_possible += idf * (k1 + 1.0)
                    for cid, tok_counts, dl, title, section in row_token_sets:
                        raw = 0.0
                        matched_cnt = 0
                        title_sec_tokens = set(tokenize_for_fts(f"{title} {section}").split())
                        for qtok in q_set:
                            tf = tok_counts.get(qtok, 0)
                            if tf <= 0:
                                continue
                            matched_cnt += 1
                            df = doc_freq.get(qtok, 1)
                            idf = math.log(1.0 + (total_chunks - df + 0.5) / (df + 0.5))
                            tf_norm = (tf * (k1 + 1.0)) / (tf + k1 * (1.0 - b_param + b_param * dl / max(1.0, avg_dl)))
                            boost = 1.25 if qtok in title_sec_tokens else 1.0
                            raw += idf * tf_norm * boost
                        coverage = matched_cnt / max(1, len(q_set))
                        norm_score = (raw / max(1e-6, max_possible)) * 0.75 + coverage * 0.25
                        bm25_list.append((cid, min(1.0, norm_score)))
                    bm25_list.sort(key=lambda pair: (-pair[1], pair[0]))
                    for rank_idx, (cid, sc) in enumerate(bm25_list[:pool_k], start=1):
                        fts_ranks[cid] = rank_idx
                        fts_scores[cid] = sc

            vec_schema = self._get_meta("vec_schema") or {}
            sig = self._embedding_signature() or ("custom-embed" if self._embed_fn is not None else "")
            can_try_vec = (
                self.vec_available
                and self._vec_table_exists()
                and bool(sig)
                and vec_schema.get("signature") == sig
                and self.db.execute("SELECT 1 FROM chunks WHERE has_vector = 1 LIMIT 1").fetchone() is not None
            )

        vec_ranks = {}
        vec_scores = {}
        retrieval_mode = "keyword_fallback"
        fallback_reason = ""

        if can_try_vec:
            try:
                q_vec = self._call_embed([q])[0]
                if len(q_vec) == int(vec_schema.get("dim", 0)):
                    with self.lock:
                        rows = self.db.execute(
                            "SELECT chunk_id, distance FROM chunks_vec WHERE embedding MATCH ? AND k = ? ORDER BY distance ASC",
                            (_pack_vector(q_vec), pool_k),
                        ).fetchall()
                    rank_idx = 0
                    for row in rows:
                        cid = int(row["chunk_id"])
                        if source_filter:
                            with self.lock:
                                match_src = self.db.execute(
                                    "SELECT documents.source_type FROM chunks JOIN documents ON documents.id = chunks.doc_id WHERE chunks.id = ?",
                                    (cid,),
                                ).fetchone()
                            if not match_src or match_src["source_type"] != source_filter:
                                continue
                        rank_idx += 1
                        dist = float(row["distance"])
                        vec_ranks[cid] = rank_idx
                        vec_scores[cid] = max(0.0, min(1.0, 1.0 - dist))
                    retrieval_mode = "hybrid"
                else:
                    fallback_reason = "向量维度与当前索引不一致，已自动使用 FTS5 关键词检索；请重建向量索引"
            except Exception as exc:
                fallback_reason = str(exc) if isinstance(exc, ValueError) else "向量检索暂不可用，已自动降级为 FTS5 关键词检索"
        else:
            if not self._embedding_cfg and self._embed_fn is None:
                fallback_reason = "未配置 Embedding 向量模型，当前使用中文 Bigram + SQLite FTS5 BM25 检索"
            else:
                fallback_reason = "当前分块尚未构建向量索引，使用 FTS5 关键词检索；可在设置中点击构建向量索引"

        candidate_ids = list(dict.fromkeys(list(vec_ranks.keys()) + list(fts_ranks.keys())))
        if not candidate_ids:
            return {
                "query": q,
                "retrievalMode": retrieval_mode,
                "fallbackReason": fallback_reason,
                "matchedTerms": display_terms,
                "hits": [],
            }

        with self.lock:
            placeholders = ",".join("?" for _ in candidate_ids)
            meta_rows = {
                int(r["chunk_id"]): dict(r)
                for r in self.db.execute(
                    f"""
                    SELECT chunks.id AS chunk_id, chunks.doc_id, chunks.chunk_index, chunks.section,
                           chunks.page, chunks.content, chunks.char_count, chunks.has_vector,
                           documents.title, documents.source_type, documents.symbol, documents.market,
                           documents.filename
                    FROM chunks
                    JOIN documents ON documents.id = chunks.doc_id
                    WHERE chunks.id IN ({placeholders})
                    """,
                    candidate_ids,
                )
            }

        scored = []
        k_rrf = 60.0
        max_rrf = 1.0 / (k_rrf + 1.0)
        for cid in candidate_ids:
            row = meta_rows.get(cid)
            if not row:
                continue
            v_score = vec_scores.get(cid)
            f_score = fts_scores.get(cid)
            if retrieval_mode == "hybrid":
                rrf = (0.6 / (k_rrf + vec_ranks[cid]) if cid in vec_ranks else 0.0) + (
                    0.4 / (k_rrf + fts_ranks[cid]) if cid in fts_ranks else 0.0
                )
                combined = min(1.0, rrf / max_rrf)
            else:
                combined = float(f_score or 0.0)

            symbol_boost = 0.0
            if symbol_norm and row["symbol"]:
                doc_sym = row["symbol"].upper()
                if doc_sym == symbol_norm or doc_sym.split("-")[0] == symbol_norm.split("-")[0]:
                    symbol_boost = 0.08
            final_score = min(1.0, combined + symbol_boost)

            content_lower = row["content"].lower()
            hit_terms = [t for t in display_terms if t.lower() in content_lower][:10]
            scored.append(
                {
                    "chunkId": cid,
                    "docId": row["doc_id"],
                    "chunkIndex": row["chunk_index"],
                    "title": row["title"],
                    "sourceType": row["source_type"],
                    "symbol": row["symbol"],
                    "market": row["market"],
                    "filename": row["filename"],
                    "section": row["section"],
                    "page": row["page"],
                    "content": row["content"],
                    "excerpt": row["content"][:220] + ("…" if len(row["content"]) > 220 else ""),
                    "score": round(final_score, 4),
                    "vectorScore": round(v_score, 4) if v_score is not None else None,
                    "ftsScore": round(f_score, 4) if f_score is not None else None,
                    "symbolBoost": symbol_boost > 0,
                    "matchedTerms": hit_terms,
                }
            )

        scored.sort(key=lambda item: (-item["score"], -(item["vectorScore"] or 0.0), -(item["ftsScore"] or 0.0), item["chunkId"]))
        hits = []
        for idx, item in enumerate(scored[:top_k], start=1):
            item["citation"] = idx
            hits.append(item)

        return {
            "query": q,
            "retrievalMode": retrieval_mode,
            "fallbackReason": fallback_reason,
            "matchedTerms": display_terms,
            "hits": hits,
        }
