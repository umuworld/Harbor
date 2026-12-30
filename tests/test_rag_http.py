"""HTTP & SSE integration tests for RAG routes, fast RAG chat, and TradingAgents RAG injection."""
import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app
import rag_chat


class RAGHTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.engine = app.Engine(cls.tmp.name)
        cls.server = app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        cls.server.engine, cls.server.token, cls.server.csrf = cls.engine, "rag-session", "rag-csrf"
        cls.base = "http://127.0.0.1:%d" % cls.server.server_port
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.engine.rag.close()
        cls.engine.store.db.close()
        cls.tmp.cleanup()

    def request(self, path, data=None, headers=None, session=True):
        h = {"Cookie": "harbor_%s=rag-session" % self.server.server_port} if session else {}
        if data is not None:
            h.update({"Content-Type": "application/json", "X-Harbor-Token": "rag-csrf"})
        h.update(headers or {})
        req = urllib.request.Request(
            self.base + path,
            headers=h,
            data=json.dumps(data).encode("utf-8") if data is not None else None,
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.headers, e.read()

    def test_rag_auth_and_csrf_enforced(self):
        self.assertEqual(self.request("/api/rag/status", session=False)[0], 400)
        self.assertEqual(self.request("/api/rag/documents", session=False)[0], 400)
        self.assertEqual(self.request("/api/rag/seed-demo", {}, headers={"X-Harbor-Token": "bad"})[0], 400)
        self.assertEqual(self.request("/api/rag/chat", {"prompt": "test"}, headers={"X-Harbor-Token": "bad"})[0], 400)

    def test_rag_lifecycle_seed_upload_search_delete(self):
        code, _, raw = self.request("/api/capabilities")
        self.assertEqual(code, 200)
        caps = json.loads(raw)["features"]
        self.assertIn("rag", caps)
        self.assertIn("rag/chat", caps)
        self.assertIn("cn/hk", caps)

        code, _, raw = self.request("/api/rag/seed-demo", {})
        self.assertEqual(code, 200)
        seeded = json.loads(raw)
        self.assertEqual(seeded["added"] + seeded["skipped"], 4)

        code, _, raw = self.request("/api/rag/documents")
        self.assertEqual(code, 200)
        docs = json.loads(raw)["items"]
        self.assertGreaterEqual(len(docs), 4)

        doc_id = docs[0]["id"]
        code, _, raw = self.request("/api/rag/document?id=" + doc_id)
        self.assertEqual(code, 200)
        detail = json.loads(raw)
        self.assertTrue(len(detail["chunks"]) >= 1)

        code, _, raw = self.request("/api/rag/search", {"query": "0.786 斐波那契 失效", "topK": 3, "symbol": "BTC-USDT"})
        self.assertEqual(code, 200)
        sr = json.loads(raw)
        self.assertEqual(sr["retrievalMode"], "keyword_fallback")
        self.assertTrue(sr["hits"])
        self.assertIn("0.786", sr["hits"][0]["content"])

        # Upload custom markdown & delete it
        code, _, raw = self.request("/api/rag/documents", {
            "filename": "custom-plan.md",
            "title": "小组测试策略",
            "symbol": "ETH-USDT",
            "market": "crypto",
            "content": "# 风险控制\n跌破日线 MA60 且放量时减仓一半。",
        })
        self.assertEqual(code, 200)
        uploaded_id = json.loads(raw)["document"]["id"]
        code, _, raw = self.request("/api/rag/documents/delete", {"id": uploaded_id})
        self.assertEqual(code, 200)

    def test_fast_rag_chat_sse_stream(self):
        self.request("/api/rag/seed-demo", {})
        payload = {
            "prompt": "结合知识库，0.786 回撤位失效怎么判断？",
            "symbol": "BTC-USDT",
            "market": "crypto",
            "timeframe": "1h",
            "chart": {"symbol": "BTC-USDT", "period": "1H", "indicators": [{"name": "MA 60", "value": 95000}], "drawings": []},
            "useRag": True,
            "topK": 3,
        }

        def fake_stream(packet):
            assert packet["citations"], "Retrieved citations must reach prompt builder"
            msgs = rag_chat.build_rag_messages(packet)
            assert "[1]" in msgs[0]["content"]
            yield "根据知识库证据 [1]，"
            yield "若收盘有效跌破 0.786 回撤位则结构失效。"

        orig_stream = rag_chat.stream_rag_chat
        with patch.object(self.engine, "ai", {"provider": "ollama", "quick_model": "qwen", "deep_model": "qwen", "key": ""}), \
             patch("rag_chat.stream_rag_chat", side_effect=lambda h, e, d: orig_stream(h, e, d, stream_fn=fake_stream)):
            code, headers, raw = self.request("/api/rag/chat", payload)
            self.assertEqual(code, 200)
            self.assertIn("text/event-stream", headers["Content-Type"])
            text = raw.decode("utf-8")
            self.assertIn("event: started", text)
            self.assertIn("event: citations", text)
            self.assertIn("event: delta", text)
            self.assertIn("[1]", text)
            self.assertIn("event: done", text)

    def test_ai_settings_accept_fundamentals_and_risk_rounds(self):
        code, _, raw = self.request("/api/ai", {
            "provider": "ollama",
            "quick_model": "qwen2.5",
            "deep_model": "qwen2.5",
            "debate_rounds": 2,
            "risk_rounds": 3,
            "analysts": ["market", "fundamentals", "news", "social"],
        })
        self.assertEqual(code, 200)
        self.assertEqual(self.engine.ai["risk_rounds"], 3)
        self.assertIn("fundamentals", self.engine.ai["analysts"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
