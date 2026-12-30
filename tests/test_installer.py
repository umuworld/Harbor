"""Exercise installer paths with fake tools; never download or install packages."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
INSTALLER = ROOT / "安装 TradingAgents.command"
ZSH = shutil.which("zsh")
MOCK_TOOL = "#!" + sys.executable + r'''
import json, os, pathlib, sys
args = sys.argv[1:]
entry = {
    "tool": sys.argv[0], "args": args, "cwd": os.getcwd(),
    "python_env": {key: os.environ.get(key) for key in
                   ("PYTHONHOME", "PYTHONPATH", "PYTHONEXECUTABLE", "__PYVENV_LAUNCHER__")},
}
if "-r" in args:
    requirements = pathlib.Path(args[args.index("-r") + 1])
    entry["requirements_path"] = str(requirements)
    entry["requirements"] = requirements.read_text()
with open(os.environ["HARBOR_TEST_LOG"], "a") as stream:
    stream.write(json.dumps(entry) + "\n")
if "venv" in args:
    target = pathlib.Path(args[-1]) / "bin" / "python"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(pathlib.Path(__file__).read_text())
    target.chmod(0o755)
if "install" in args:
    sys.exit(int(os.environ.get("HARBOR_TEST_INSTALL_EXIT", "0")))
'''


@unittest.skipUnless(ZSH, "requires zsh")
class InstallerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="Harbor 安装测试 ")
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name).resolve()
        self.app = self.base / "应用目录"
        vendor = self.app / "vendor" / "TradingAgents"
        vendor.mkdir(parents=True)
        (vendor / "pyproject.toml").write_text("[project]\nname = 'tradingagents'\n")
        self.original_requirements = (ROOT / "requirements-lock.txt").read_text()
        (self.app / "requirements-lock.txt").write_text(self.original_requirements)
        shutil.copy2(INSTALLER, self.app / INSTALLER.name)
        self.bin = self.base / "mock-bin"
        self.bin.mkdir()
        self.log = self.base / "calls.jsonl"
        self.env = os.environ.copy()
        # Model an isolated user's home so fallback tool discovery cannot find
        # real uv, pip, or Python installations during these behavior tests.
        self.env["HOME"] = str(self.base / "mock-user")
        self.env["PATH"] = str(self.bin)
        self.env["HARBOR_TEST_LOG"] = str(self.log)
        for name in ("PYTHONHOME", "PYTHONPATH", "PYTHONEXECUTABLE", "__PYVENV_LAUNCHER__"):
            self.env[name] = "/unrelated-python-installation"

    def mock_tool(self, path):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(MOCK_TOOL)
        path.chmod(0o755)

    def run_installer(self, **options):
        return subprocess.run([ZSH, str(self.app / INSTALLER.name)],
                              cwd="/", env=self.env, stdin=subprocess.DEVNULL,
                              capture_output=True, text=True, timeout=15, **options)

    def calls(self):
        return [json.loads(line) for line in self.log.read_text().splitlines()]

    def assert_install(self, result):
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        self.assertIn("安装完成", result.stdout)
        calls = self.calls()
        for call in calls:
            self.assertEqual(call["cwd"], "/")
            self.assertTrue(Path(call["tool"]).is_absolute())
            self.assertTrue(all(value is None for value in call["python_env"].values()))
        install = next(call for call in calls if "install" in call["args"])
        expected = "\n".join(line for line in self.original_requirements.splitlines()
                             if line != "-e ./vendor/TradingAgents") + "\n"
        self.assertEqual(install["requirements"], expected)
        self.assertEqual(install["args"][-2:], ["--editable", str(self.app / "vendor/TradingAgents")])
        self.assertFalse(Path(install["requirements_path"]).exists(), "temporary requirements must be removed")
        self.assertEqual((self.app / "requirements-lock.txt").read_text(), self.original_requirements)
        return calls

    def test_uv_creates_and_installs_using_absolute_paths(self):
        self.mock_tool(self.bin / "uv")
        calls = self.assert_install(self.run_installer())
        self.assertEqual(calls[0]["args"], ["venv", "--python", "3.12", str(self.app / ".venv")])
        self.assertEqual(calls[1]["args"][:4], ["pip", "install", "--python", str(self.app / ".venv/bin/python")])

    def test_installed_mac_app_does_not_reinstall_dependencies(self):
        self.mock_tool(Path(self.env["HOME"]) / "Applications/Harbor.app/Contents/MacOS/Harbor")
        (self.app / "requirements-lock.txt").unlink()
        result = self.run_installer()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Harbor 已安装", result.stdout)
        self.assertFalse(self.log.exists())

    def test_pip_fallback_creates_and_installs_using_absolute_paths(self):
        self.mock_tool(self.bin / "python3.12")
        calls = self.assert_install(self.run_installer())
        self.assertEqual(calls[1]["args"], ["-E", "-m", "venv", str(self.app / ".venv")])
        self.assertEqual(calls[2]["tool"], str(self.app / ".venv/bin/python"))
        self.assertEqual(calls[2]["args"][:4], ["-E", "-m", "pip", "install"])

    def test_existing_environment_is_not_recreated(self):
        self.mock_tool(self.bin / "uv")
        self.mock_tool(self.app / ".venv/bin/python")
        calls = self.assert_install(self.run_installer())
        self.assertEqual(len(calls), 1)
        self.assertIn("install", calls[0]["args"])

    def test_recovers_from_deleted_inherited_directory(self):
        self.mock_tool(self.bin / "uv")
        vanished = self.base / "removed-cwd"
        vanished.mkdir()

        def remove_current_directory():
            os.chdir(vanished)
            os.rmdir(vanished)

        self.assert_install(self.run_installer(preexec_fn=remove_current_directory))

    def test_install_failure_preserves_exit_and_cleans_temporary_requirements(self):
        self.mock_tool(self.bin / "uv")
        self.env["HARBOR_TEST_INSTALL_EXIT"] = "37"
        result = self.run_installer()
        self.assertEqual(result.returncode, 37, result.stderr + result.stdout)
        self.assertIn("安装未完成", result.stdout)
        self.assertNotIn("安装完成。", result.stdout)
        install = self.calls()[-1]
        self.assertFalse(Path(install["requirements_path"]).exists())

    def test_inaccessible_package_reports_directory_access_without_running_tools(self):
        self.mock_tool(self.bin / "uv")
        (self.app / "requirements-lock.txt").unlink()
        result = self.run_installer()
        self.assertEqual(result.returncode, 1)
        self.assertIn("无法读取安装文件", result.stdout)
        self.assertIn("文稿文件夹", result.stdout)
        self.assertFalse(self.log.exists())
