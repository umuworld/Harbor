#!/bin/zsh
harbor_dir="${0:A:h}"
harbor_installed="$HOME/Applications/Harbor.app"

# Once installed as a Mac app, this original shortcut opens that copy.
if [[ $# == 0 && -x "$harbor_installed/Contents/MacOS/Harbor" ]]; then
  /usr/bin/open "$harbor_installed"
  exit $?
fi

harbor_pause() {
  if [[ -t 0 ]]; then
    read '?按回车关闭'
  fi
}

if [[ ! -r "$harbor_dir/app.py" ]]; then
  echo '无法读取程序文件：请确认文件夹完整，且终端获准访问该目录。'
  harbor_pause
  exit 1
fi
if [[ ! -x "$harbor_dir/.venv/bin/python" ]]; then
  echo '首次使用：请先双击「安装 TradingAgents.command」。'
  harbor_pause
  exit 1
fi

# Finder/Terminal may inherit an unavailable working directory. Do not make
# Python resolve a relative executable there; keep the venv path (not its target).
if ! builtin cd -- /; then
  echo '无法进入启动目录，请关闭本窗口后重新打开。'
  harbor_pause
  exit 1
fi
unset PYTHONHOME PYTHONPATH PYTHONEXECUTABLE __PYVENV_LAUNCHER__
export PYTHON_DOTENV_DISABLED=1
"$harbor_dir/.venv/bin/python" -E -B "$harbor_dir/app.py" "$@"
harbor_exit=$?
if [[ $harbor_exit != 0 ]]; then
  echo '启动未完成，请保留本窗口的错误信息。'
  harbor_pause
fi
exit "$harbor_exit"
