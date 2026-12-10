#!/usr/bin/env bash
set -euo pipefail
umask 077

source_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
target_dir="${CPD_INSTALL_DIR:-$HOME/.local/share/bot_and_top_cpd_agent_develop_platform}"
bind_address="${CPD_HOST:-0.0.0.0}"
port="${CPD_PORT:-3000}"
case "$target_dir" in /*) ;; *) echo "CPD_INSTALL_DIR 须为绝对路径" >&2; exit 1 ;; esac
if [[ "$(uname -m)" != x86_64 ]]; then
    echo "此离线包需要 Linux x86_64。" >&2
    exit 1
fi
command -v ssh >/dev/null || { echo "需要系统 OpenSSH 客户端。" >&2; exit 1; }
if [[ ! -x "$source_dir/vendor/opencode" || ! -f "$source_dir/dist/index.html" ||
      ! -x "$source_dir/vendor/python/bin/python3" || ! -x "$source_dir/vendor/pandoc/bin/pandoc" ]]; then
    echo "缺少运行文件，请从完整离线发布包运行 install.sh。" >&2
    exit 1
fi
if [[ -n "${CPD_TLS_CERT:-}" || -n "${CPD_TLS_KEY:-}" ]]; then
    [[ -r "${CPD_TLS_CERT:-}" && -r "${CPD_TLS_KEY:-}" ]] ||
        { echo "需要可读的 CPD_TLS_CERT 和 CPD_TLS_KEY。" >&2; exit 1; }
fi
# Validate the archive before copying it over an existing installation.
export PYTHONNOUSERSITE=1
unset PYTHONHOME PYTHONPATH
if ! "$source_dir/vendor/python/bin/python3" -I -c 'import sqlite3, ssl, termios, pip'; then
    echo "包内 Python 无法运行。" >&2
    exit 1
fi
if ! "$source_dir/vendor/pandoc/bin/pandoc" --version >/dev/null; then
    echo "包内 Pandoc 无法运行。" >&2
    exit 1
fi
mkdir -p "$target_dir/data" "$target_dir/docs"
check_dir="$(mktemp -d)"
trap 'rm -rf -- "$check_dir"' EXIT
XDG_DATA_HOME="$check_dir/data" XDG_CONFIG_HOME="$check_dir/config" XDG_CACHE_HOME="$check_dir/cache" \
    XDG_STATE_HOME="$check_dir/state" OPENCODE_DISABLE_MODELS_FETCH=true \
    "$source_dir/vendor/opencode" --version

pid_file="$target_dir/data/server.pid"
if [[ -f "$pid_file" ]]; then
    pid="$(cat "$pid_file")"
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null &&
        grep -Fzqx -- "$target_dir/server.py" "/proc/$pid/cmdline" 2>/dev/null; then
        echo "平台已运行（PID $pid）。安装更新前请先结束该进程。"
        exit 0
    fi
fi
if [[ "$source_dir" != "$target_dir" ]]; then
    cp -R -- "$source_dir/install.sh" "$source_dir/server.py" "$source_dir/modelgate.py" "$source_dir/workflow.py" "$source_dir/workflow_runtime.py" "$source_dir/dist" \
        "$source_dir/vendor" "$source_dir/skills" "$source_dir/README.md" "$target_dir/"
    if [[ -f "$source_dir/INSTALLATION.md" ]]; then
        cp -- "$source_dir/INSTALLATION.md" "$target_dir/"
    fi
    if [[ -d "$source_dir/licenses" ]]; then
        cp -R -- "$source_dir/licenses" "$target_dir/"
    fi
fi
export PATH="$target_dir/vendor/python/bin:$target_dir/vendor/pandoc/bin:$PATH"
python_bin="$target_dir/vendor/python/bin/python3"
wheels=("$source_dir/vendor/wheels"/pillow-*.whl "$source_dir/vendor/wheels"/pyyaml-*.whl)
if [[ "${#wheels[@]}" != 2 || ! -f "${wheels[0]}" || ! -f "${wheels[1]}" ]]; then
    echo "缺少包内 Pillow 或 PyYAML wheel。" >&2
    exit 1
fi
printf 'WD2MD Python 环境  %s\n' "$python_bin"
"$python_bin" -I -m pip --isolated --disable-pip-version-check install \
    --no-index --no-deps --no-compile --force-reinstall "${wheels[@]}"
"$python_bin" -I -c 'import PIL, yaml; print("Pillow", PIL.__version__, "PyYAML", yaml.__version__)'
export CPD_PYTHON="$python_bin" CPD_PANDOC="$target_dir/vendor/pandoc/bin/pandoc"
args=(--host "$bind_address" --port "$port")
protocol=http
if [[ -n "${CPD_TLS_CERT:-}" ]]; then
    args+=(--cert "$CPD_TLS_CERT" --tls-key "$CPD_TLS_KEY")
    protocol=https
fi
cd -P -- "$target_dir"
CPD_DATA_DIR="$target_dir/data" CPD_DOCS_DIR="$target_dir/docs" \
    nohup "$python_bin" "$target_dir/server.py" "${args[@]}" </dev/null >>"$target_dir/data/server.log" 2>&1 &
pid=$!
if ! "$python_bin" - "$bind_address" "$port" "$protocol" "$pid" <<'PY'
import os
import ssl
import sys
import time
from urllib.request import urlopen
host, port, protocol, pid = sys.argv[1:]
host = "127.0.0.1" if host == "0.0.0.0" else host
for attempt in range(50):
    try:
        os.kill(int(pid), 0)
        with urlopen("{}://{}:{}/api/session".format(protocol, host, port),
                     context=ssl._create_unverified_context() if protocol == "https" else None,
                     timeout=0.5) as response:
            if response.status == 200:
                sys.exit(0)
    except OSError:
        time.sleep(0.1)
sys.exit(1)
PY
then
    kill "$pid" 2>/dev/null || true
    echo "启动失败，请查看 $target_dir/data/server.log" >&2
    exit 1
fi
printf '%s\n' "$pid" > "$pid_file"
addresses="$(hostname -I 2>/dev/null || true)"
if [[ "$bind_address" == 0.0.0.0 && -n "$addresses" ]]; then
    for address in $addresses; do
        [[ "$address" != *:* ]] && printf 'Windows 浏览器  %s://%s:%s\n' "$protocol" "$address" "$port"
    done
else
    printf 'Windows 浏览器  %s://%s:%s\n' "$protocol" "$bind_address" "$port"
fi
printf '访问口令文件  %s/data/access-token\n服务日志  %s/data/server.log\n' "$target_dir" "$target_dir"
