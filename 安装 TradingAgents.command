#!/bin/zsh
set -e
harbor_dir="${0:A:h}"
harbor_requirements=''

if [[ $# == 0 && -x "$HOME/Applications/Harbor.app/Contents/MacOS/Harbor" ]]; then
  echo 'Harbor 已安装。请直接打开「应用程序」中的 Harbor，无需再次安装。'
  exit 0
fi

harbor_pause() {
  if [[ -t 0 ]]; then
    read '?按回车关闭'
  fi
}

harbor_fail() {
  local harbor_exit="$1"
  echo '安装未完成，请保留窗口中的错误信息。'
  harbor_pause
  exit "$harbor_exit"
}

harbor_cleanup() {
  if [[ -n "$harbor_requirements" ]]; then
    /bin/rm -f -- "$harbor_requirements"
  fi
}
trap 'harbor_fail $?' ZERR
trap harbor_cleanup EXIT

if [[ ! -r "$harbor_dir/requirements-lock.txt" || ! -r "$harbor_dir/vendor/TradingAgents/pyproject.toml" ]]; then
  echo '无法读取安装文件。请确认 HarborTrader 文件夹完整，并允许终端访问程序所在文件夹。'
  echo '如果程序放在「文稿」中：系统设置 → 隐私与安全性 → 文件与文件夹 → 终端 → 文稿文件夹。'
  harbor_pause
  exit 1
fi

# Do not let Python or uv depend on an inherited, unavailable working directory.
if ! builtin cd -- /; then
  echo '无法进入安装目录，请关闭本窗口后重新打开。'
  harbor_pause
  exit 1
fi
unset PYTHONHOME PYTHONPATH PYTHONEXECUTABLE __PYVENV_LAUNCHER__
export PYTHON_DOTENV_DISABLED=1

# Keep every pinned dependency unchanged. Pass the bundled editable project as
# a separate absolute argument so paths containing spaces work with uv and pip.
harbor_requirements=$(/usr/bin/mktemp /tmp/harbor-requirements.XXXXXX)
while IFS= read -r harbor_line || [[ -n "$harbor_line" ]]; do
  if [[ "$harbor_line" != '-e ./vendor/TradingAgents' ]]; then
    print -r -- "$harbor_line"
  fi
done < "$harbor_dir/requirements-lock.txt" > "$harbor_requirements"

uv_tool=$(whence -p uv || true)
if [[ -z "$uv_tool" && -x "$HOME/.local/bin/uv" ]]; then
  uv_tool="$HOME/.local/bin/uv"
fi
if [[ -n "$uv_tool" ]]; then
  uv_tool="${uv_tool:a}"
  if [[ ! -x "$harbor_dir/.venv/bin/python" ]]; then
    "$uv_tool" venv --python 3.12 "$harbor_dir/.venv"
  fi
  "$uv_tool" pip install --python "$harbor_dir/.venv/bin/python" -r "$harbor_requirements" --editable "$harbor_dir/vendor/TradingAgents"
else
  python_tool=''
  for candidate in python3.12 python3.13 python3.11 python3; do
    candidate_tool=$(whence -p "$candidate" || true)
    if [[ -z "$candidate_tool" ]]; then
      continue
    fi
    candidate_tool="${candidate_tool:a}"
    if "$candidate_tool" -E -c 'import sys; assert sys.version_info >= (3,11)' 2>/dev/null; then
      python_tool="$candidate_tool"
      break
    fi
  done
  if [[ -z "$python_tool" ]]; then
    echo '未找到 Python 3.11 或更新版本。请从 https://www.python.org/downloads/macos/ 安装后再双击此文件。'
    harbor_pause
    exit 1
  fi
  if [[ ! -x "$harbor_dir/.venv/bin/python" ]]; then
    "$python_tool" -E -m venv "$harbor_dir/.venv"
  fi
  "$harbor_dir/.venv/bin/python" -E -m pip install -r "$harbor_requirements" --editable "$harbor_dir/vendor/TradingAgents"
fi
printf '\n安装完成。现在可以双击「启动 Harbor.command」。\n'
harbor_pause
