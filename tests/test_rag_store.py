"""Unit tests for local hybrid RAG store (FTS5 CJK BM25 + sqlite-vec RRF + PDF/MD/History sync)."""
import base64
import json
import sys
import tempfile
from pathlib import Path
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from rag_store import RAGStore, tokenize_for_fts, chunk_markdown


def test_cjk_bigram_tokenizer_and_markdown_chunking():
    tokens = tokenize_for_fts("比特币 BTC-USDT 跌破 0.786 斐波那契支撑位")
    assert "btc" in tokens and "usdt" in tokens and "0.786" in tokens
    assert "比特" in tokens and "斐波" in tokens and "支撑" in tokens
    md = "# 总纲\n\n## 第一节\n" + ("趋势线与均线共振分析。" * 60) + "\n\n## 第二节\n风控纪律。"
    chunks = chunk_markdown(md, max_chars=240, overlap=40)
    assert len(chunks) >= 3
    assert chunks[0]["section"] == "总纲 / 第一节"
    assert chunks[-1]["section"] == "总纲 / 第二节"


def test_demo_seed_fts_search_and_delete():
    with tempfile.TemporaryDirectory() as tmp:
        store = RAGStore(tmp)
        res = store.seed_demo_documents()
        assert res["added"] == 4 and res["skipped"] == 0
        # Idempotent re-seed
        res2 = store.seed_demo_documents()
        assert res2["added"] == 0 and res2["skipped"] == 4

        cn_out = store.search("科创板 20% 涨跌幅 T+1 交易制度", top_k=3)
        assert len(cn_out["hits"]) >= 1
        assert "科创" in cn_out["hits"][0]["content"] or "20%" in cn_out["hits"][0]["content"]

        out = store.search("斐波那契 0.786 回撤位 失效条件", top_k=3, symbol="BTC-USDT")
        assert out["retrievalMode"] == "keyword_fallback"
        assert len(out["hits"]) >= 1
        assert "0.786" in out["hits"][0]["content"]
        assert out["hits"][0]["citation"] == 1
        assert out["hits"][0]["vectorScore"] is None
        assert out["hits"][0]["ftsScore"] > 0

        # Delete document cleans both chunks and FTS index
        doc_id = out["hits"][0]["docId"]
        before_docs = store.status()["documents"]
        store.delete_document(doc_id)
        assert store.status()["documents"] == before_docs - 1
        with pytest.raises(ValueError):
            store.get_document(doc_id)
        store.close()


def test_hybrid_sqlite_vec_and_rrf_fallback():
    def fake_embed(texts):
        vecs = []
        for t in texts:
            low = t.lower()
            vecs.append([
                1.0 if ("降息" in t or "利率" in t or "fed" in low) else 0.05,
                1.0 if ("均线" in t or "斐波那契" in t or "btc" in low) else 0.05,
                1.0 if ("财报" in t or "毛利率" in t or "nvda" in low) else 0.05,
                0.1,
            ])
        return vecs

    with tempfile.TemporaryDirectory() as tmp:
        store = RAGStore(tmp, embed_fn=fake_embed)
        assert store.vec_available, "Harbor runtime must support sqlite-vec"
        store.ingest_upload({
            "title": "宏观利率纪要",
            "filename": "macro.md",
            "content": "# 美联储政策\n实际利率下行通常利好科技成长与黄金。",
            "market": "us",
        })
        store.ingest_upload({
            "title": "英伟达财报摘要",
            "filename": "nvda.md",
            "symbol": "NVDA",
            "market": "us",
            "content": "# 季度财务\n数据中心毛利率维持高位，AI 芯片需求强劲。",
        })
        st = store.status()
        assert st["documents"] == 2
        assert st["vectorizedChunks"] == st["chunks"]
        assert st["retrievalMode"] == "hybrid"

        # Query semantically matching 'fed' even with zero Chinese keyword overlap
        res = store.search("fed rate cut impact", top_k=2)
        assert res["retrievalMode"] == "hybrid"
        assert res["hits"][0]["title"] == "宏观利率纪要"
        assert res["hits"][0]["vectorScore"] is not None and res["hits"][0]["vectorScore"] > 0.9

        # If embedding fails at query time, fall back cleanly to FTS5 without crashing
        def broken_embed(texts):
            raise ValueError("模拟 Embedding 超时")

        store._embed_fn = broken_embed
        fallback = store.search("英伟达毛利率", top_k=2)
        assert fallback["retrievalMode"] == "keyword_fallback"
        assert "超时" in fallback["fallbackReason"]
        assert fallback["hits"][0]["title"] == "英伟达财报摘要"
        store.close()


def test_sync_research_history_and_upload_validation():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        job_dir = root / "research" / "job-brief-1"
        job_dir.mkdir(parents=True)
        (job_dir / "shell-result.json").write_text(
            json.dumps({
                "id": "job-brief-1",
                "source": "briefing",
                "status": "complete",
                "date": "2026-12-17",
                "reports": {
                    "daily_crypto": "## 比特币动态\n现货 ETF 资金净流入持续改善。",
                    "daily_gold": "## 黄金动态\n央行购金需求支撑金价。",
                },
            }, ensure_ascii=False),
            encoding="utf-8",
        )
        # Incomplete job must be ignored
        bad_dir = root / "research" / "job-fail"
        bad_dir.mkdir(parents=True)
        (bad_dir / "shell-result.json").write_text(
            json.dumps({"id": "job-fail", "source": "symbol", "status": "failed", "reports": {"market_report": "x"}}),
            encoding="utf-8",
        )

        store = RAGStore(tmp)
        synced = store.sync_research_history(root / "research")
        assert synced["added"] == 1 and synced["skipped"] == 0
        # Re-sync is idempotent
        synced2 = store.sync_research_history(root / "research")
        assert synced2["added"] == 0 and synced2["skipped"] == 1

        hit = store.search("现货 ETF 资金净流入", top_k=3)
        assert hit["hits"] and hit["hits"][0]["sourceType"] == "briefing"

        # Base64 upload works and rejects invalid extensions
        b64 = base64.b64encode("# 策略笔记\n仓位控制是第一原则。".encode("utf-8")).decode("ascii")
        up = store.ingest_upload({"filename": "notes.md", "contentBase64": b64})
        assert not up["skipped"] and up["document"]["chunk_count"] >= 1
        with pytest.raises(ValueError):
            store.ingest_upload({"filename": "malware.exe", "content": "abc"})
        store.close()
