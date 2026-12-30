"""Exercise the macOS launcher without starting a server or opening a browser."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
LAUNCHER = ROOT / "启动 Harbor.command"


@unittest.skipUnless(shutil.which("zsh") and (ROOT / ".venv/bin/python").exists(),
                     "requires the installed local zsh/Python runtime")
class LauncherTests(unittest.TestCase):
    def run_help(self, **options):
        return subprocess.run(["zsh", str(LAUNCHER), "--help"],
                              capture_output=True, text=True, stdin=subprocess.DEVNULL,
                              timeout=15, **options)

    def test_launch_outside_app_with_unrelated_python_environment(self):
        env = os.environ.copy()
        for name in ("PYTHONHOME", "PYTHONPATH", "PYTHONEXECUTABLE", "__PYVENV_LAUNCHER__"):
            env[name] = "/not-a-harbor-python"
        result = self.run_help(cwd="/", env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("--no-browser", result.stdout)

    def test_launch_recovers_from_deleted_inherited_directory(self):
        with tempfile.TemporaryDirectory(prefix="harbor-launch-") as folder:
            vanished = Path(folder) / "removed-cwd"
            vanished.mkdir()

            def remove_current_directory():
                os.chdir(vanished)
                os.rmdir(vanished)

            result = self.run_help(cwd="/", preexec_fn=remove_current_directory)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("--no-browser", result.stdout)

    def test_missing_runtime_exits_without_waiting_for_input(self):
        with tempfile.TemporaryDirectory(prefix="Harbor 测试 ") as folder:
            target = Path(folder)
            shutil.copy2(LAUNCHER, target / LAUNCHER.name)
            (target / "app.py").write_text("raise AssertionError('must not run')")
            result = subprocess.run(["zsh", str(target / LAUNCHER.name)],
                                    capture_output=True, text=True, stdin=subprocess.DEVNULL,
                                    timeout=10, cwd="/", env={**os.environ, "HOME": folder})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("安装 TradingAgents.command", result.stdout)
