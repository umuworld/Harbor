"""macOS Keychain encrypted persistence for Harbor research-only credentials.

Stores ONLY research settings (TradingAgents LLM config, FRED/Tushare tokens,
and RAG Embedding config) in the user's macOS login Keychain via `/usr/bin/security`.
Never writes plaintext secrets to project files or SQLite, never passes secrets in
command-line arguments (uses stdin to `security -i`), and never persists OKX
broker trading keys.
"""
import base64
import hashlib
import json
import os
import subprocess
import sys
import threading
from pathlib import Path

SERVICE_NAME = "HarborTrader.research"
ITEM_LABEL = "Harbor Research Keys"
SECTIONS = ("ai", "data_sources", "rag_embedding")


class KeychainStore:
    """Thread-safe macOS Keychain wrapper scoped per Harbor data directory."""

    def __init__(self, data_dir, runner=None, enabled=None):
        self.data_dir = Path(data_dir).resolve()
        self.service = SERVICE_NAME
        self.account = hashlib.sha256(str(self.data_dir).encode("utf-8")).hexdigest()[:16]
        self._runner = runner
        self._lock = threading.RLock()
        if enabled is None:
            self.available = (runner is not None) or (sys.platform == "darwin" and os.path.exists("/usr/bin/security"))
        else:
            self.available = bool(enabled)
        self._saved_sections = set()

    def _run(self, args, input_text=None):
        if self._runner is not None:
            return self._runner(args, input_text)
        return subprocess.run(
            args,
            input=input_text,
            text=True,
            capture_output=True,
            timeout=6,
            check=False,
        )

    def _sync_flags(self, bundle):
        self._saved_sections = {k for k in SECTIONS if isinstance(bundle.get(k), dict) and bundle[k]}

    def summary(self):
        with self._lock:
            return {
                "available": self.available,
                "ai_saved": "ai" in self._saved_sections,
                "data_sources_saved": "data_sources" in self._saved_sections,
                "rag_embedding_saved": "rag_embedding" in self._saved_sections,
            }

    def load(self):
        """Read and decode the research config bundle from macOS Keychain. Never raises."""
        with self._lock:
            if not self.available:
                self._saved_sections = set()
                return {}
            try:
                proc = self._run(
                    ["/usr/bin/security", "find-generic-password", "-a", self.account, "-s", self.service, "-w"]
                )
            except Exception:
                return {}
            if proc.returncode != 0:
                self._saved_sections = set()
                return {}
            raw = (proc.stdout or "").strip()
            if not raw:
                self._saved_sections = set()
                return {}
            try:
                decoded = base64.b64decode(raw.encode("ascii")).decode("utf-8")
                data = json.loads(decoded)
            except Exception:
                return {}
            if not isinstance(data, dict):
                return {}
            clean = {k: data[k] for k in SECTIONS if isinstance(data.get(k), dict) and data[k]}
            self._sync_flags(clean)
            return clean

    def _write_bundle(self, bundle):
        clean = {k: bundle[k] for k in SECTIONS if isinstance(bundle.get(k), dict) and bundle[k]}
        if not clean:
            self._delete_item()
            self._saved_sections = set()
            return True
        payload = {"version": 1, **clean}
        b64 = base64.b64encode(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).decode("ascii")
        # Pass the base64 payload via stdin (`security -i`) so no secret ever appears in argv / ps.
        cmd = f'add-generic-password -U -a {self.account} -s {self.service} -l "{ITEM_LABEL}" -w {b64}\n'
        try:
            proc = self._run(["/usr/bin/security", "-i"], input_text=cmd)
        except Exception:
            return False
        if proc.returncode != 0:
            return False
        self._sync_flags(clean)
        return True

    def _delete_item(self):
        try:
            self._run(["/usr/bin/security", "delete-generic-password", "-a", self.account, "-s", self.service])
        except Exception:
            pass

    def save_section(self, section, value):
        """Persist or clear one research config section in Keychain. Returns True on success."""
        if section not in SECTIONS:
            raise ValueError("Unsupported keychain section")
        with self._lock:
            if not self.available:
                return False
            bundle = self.load()
            if isinstance(value, dict) and value:
                bundle[section] = dict(value)
            else:
                bundle.pop(section, None)
            return self._write_bundle(bundle)

    def clear_section(self, section):
        """Remove one section from Keychain without affecting others."""
        if section not in SECTIONS:
            raise ValueError("Unsupported keychain section")
        with self._lock:
            if not self.available:
                self._saved_sections.discard(section)
                return True
            bundle = self.load()
            if section not in bundle:
                self._saved_sections.discard(section)
                return True
            bundle.pop(section, None)
            return self._write_bundle(bundle)

    def clear_all(self):
        """Delete the entire Harbor research Keychain item for this data directory."""
        with self._lock:
            if self.available:
                self._delete_item()
            self._saved_sections = set()
            return True
