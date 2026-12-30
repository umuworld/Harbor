"""Unit tests for macOS Keychain research-credential persistence and Engine restart recovery."""
import re
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app
from keychain_store import KeychainStore


class FakeSecurityRunner:
    """In-memory emulator of macOS `/usr/bin/security` verifying stdin-only secret transfer."""

    def __init__(self):
        self.items = {}
        self.calls = []

    def __call__(self, args, input_text=None):
        self.calls.append((list(args), input_text))
        # Ensure no base64 secret is ever passed via argv when adding
        if args == ["/usr/bin/security", "-i"]:
            assert input_text and "add-generic-password" in input_text
            m_acct = re.search(r"-a\s+(\S+)", input_text)
            m_svc = re.search(r"-s\s+(\S+)", input_text)
            m_w = re.search(r"-w\s+(\S+)", input_text)
            assert m_acct and m_svc and m_w
            self.items[(m_svc.group(1), m_acct.group(1))] = m_w.group(1)
            return SimpleNamespace(returncode=0, stdout="", stderr="")
        if len(args) >= 6 and args[1] == "find-generic-password":
            acct = args[args.index("-a") + 1]
            svc = args[args.index("-s") + 1]
            val = self.items.get((svc, acct))
            if val is None:
                return SimpleNamespace(returncode=44, stdout="", stderr="not found")
            return SimpleNamespace(returncode=0, stdout=val + "\n", stderr="")
        if len(args) >= 6 and args[1] == "delete-generic-password":
            acct = args[args.index("-a") + 1]
            svc = args[args.index("-s") + 1]
            self.items.pop((svc, acct), None)
            return SimpleNamespace(returncode=0, stdout="", stderr="")
        return SimpleNamespace(returncode=1, stdout="", stderr="unknown")


def test_keychain_store_roundtrip_and_stdin_secret_isolation(tmp_path):
    runner = FakeSecurityRunner()
    kc = KeychainStore(tmp_path, runner=runner)
    assert kc.available is True
    assert kc.load() == {}

    assert kc.save_section("ai", {"provider": "deepseek", "key": "sk-secret-中文-123", "quick_model": "deepseek-chat"})
    assert kc.summary()["ai_saved"] is True
    assert kc.summary()["data_sources_saved"] is False
    # Verify secret was passed via stdin, never argv
    for args, _ in runner.calls:
        assert all("sk-secret" not in a for a in args)

    loaded = kc.load()
    assert loaded["ai"]["key"] == "sk-secret-中文-123"

    assert kc.save_section("data_sources", {"tushare_token": "ts_token_12345678901234567890"})
    assert kc.summary()["data_sources_saved"] is True

    kc.clear_section("ai")
    assert kc.summary()["ai_saved"] is False
    assert kc.summary()["data_sources_saved"] is True

    kc.clear_section("data_sources")
    assert runner.items == {}
    assert kc.load() == {}


def test_engine_persists_research_keys_across_restart_without_disk_plaintext(tmp_path):
    runner = FakeSecurityRunner()
    kc1 = KeychainStore(tmp_path, runner=runner)
    e1 = app.Engine(tmp_path, keychain=kc1)
    try:
        res_ai = e1.set_ai(
            {
                "provider": "deepseek",
                "quick_model": "deepseek-chat",
                "deep_model": "deepseek-reasoner",
                "key": "sk-super-secret-llm-key",
                "debate_rounds": 2,
                "risk_rounds": 2,
                "analysts": ["market", "news", "fundamentals"],
                "remember": True,
            }
        )
        assert res_ai["configured"] is True and res_ai["remembered"] is True

        res_ds = e1.set_data_sources(
            {
                "fred_key": "a" * 32,
                "tushare_token": "ts_secret_token_9876543210",
                "remember": True,
            }
        )
        assert res_ds["fred_configured"] and res_ds["tushare_configured"] and res_ds["remembered"]

        e1.configure_rag_embedding(
            {
                "provider": "qwen-cn",
                "model": "text-embedding-v3",
                "reuseModelKey": True,
                "remember": True,
            }
        )
        status1 = e1.status()
        assert status1["keychain"] == {
            "available": True,
            "ai_saved": True,
            "data_sources_saved": True,
            "rag_embedding_saved": True,
        }
        # Never leak raw keys in status() or on-disk SQLite databases
        assert "sk-super-secret-llm-key" not in str(status1)
        assert "ts_secret_token_9876543210" not in str(status1)
        for db_file in (tmp_path / "harbor.sqlite3", tmp_path / "rag.sqlite3"):
            raw = db_file.read_bytes()
            assert b"sk-super-secret-llm-key" not in raw
            assert b"ts_secret_token_9876543210" not in raw
    finally:
        e1.symbols.pool.shutdown()
        e1.rag.close()
        e1.store.db.close()

    # Simulate fresh process restart on same data_dir & same macOS Keychain
    kc2 = KeychainStore(tmp_path, runner=runner)
    e2 = app.Engine(tmp_path, keychain=kc2)
    try:
        assert e2.ai is not None
        assert e2.ai["provider"] == "deepseek"
        assert e2.ai["key"] == "sk-super-secret-llm-key"
        assert e2.ai["quick_model"] == "deepseek-chat"
        assert e2.data_sources["fred_key"] == "a" * 32
        assert e2.data_sources["tushare_token"] == "ts_secret_token_9876543210"
        assert e2.rag.status()["embeddingConfigured"] is True
        assert e2.rag.status()["embeddingModel"] == "text-embedding-v3"

        # Updating model name without re-entering API key reuses the restored key for same provider
        e2.set_ai(
            {
                "provider": "deepseek",
                "quick_model": "deepseek-v3",
                "deep_model": "deepseek-reasoner",
                "key": "",
                "debate_rounds": 1,
                "risk_rounds": 1,
                "analysts": ["market", "news"],
                "remember": True,
            }
        )
        assert e2.ai["key"] == "sk-super-secret-llm-key"
        assert e2.ai["quick_model"] == "deepseek-v3"

        # Clear AI removes from both memory and Keychain without wiping data_sources
        e2.clear_ai()
        assert e2.ai is None
        assert e2.keychain.summary()["ai_saved"] is False
        assert e2.keychain.summary()["data_sources_saved"] is True

        # Clear all wipes entire Keychain item
        e2.clear_saved_keys()
        assert e2.data_sources == {}
        assert e2.rag.status()["embeddingConfigured"] is False
        assert runner.items == {}
    finally:
        e2.symbols.pool.shutdown()
        e2.rag.close()
        e2.store.db.close()
