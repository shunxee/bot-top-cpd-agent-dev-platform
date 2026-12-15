#!/usr/bin/env bash
set -euo pipefail

source_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
kit_dir="${CPD_OFFLINE_KIT:-$(dirname "$source_dir")/build-tools}"
name=bot_and_top_cpd_agent_develop_platform
export PATH="$kit_dir/node/bin:$PATH"
test -x "$kit_dir/node/bin/node" || { echo '缺少开发包内的 Node.js' >&2; exit 1; }

cd "$source_dir"
install_dependencies() {
    npm ci --offline --cache "$kit_dir/npm-cache" --no-audit --no-fund
    printf '%s\n' "$dependency_input" > "$dependency_marker"
}

dependency_marker=node_modules/.cpd-offline-lock
dependency_input="$(sha256sum package-lock.json) $(node --version)"
if [[ "${1:-}" == --dev ]]; then
    shift
    if [[ ! -x node_modules/.bin/vite || ! -f "$dependency_marker" ||
          "$(cat "$dependency_marker")" != "$dependency_input" ]]; then
        install_dependencies
    fi
    exec npm run dev -- "$@"
fi

install_dependencies
npm run build
if [[ "${1:-}" == --build-only ]]; then
    exit 0
fi

archive="${1:-$(dirname "$source_dir")/${name}-sles15sp7-x86_64.tar.gz}"
[[ "$archive" = /* ]] || archive="$source_dir/$archive"
stage="$(mktemp -d)"
trap 'rm -rf -- "$stage"' EXIT
tar -xzf "$kit_dir/runtime.tar.gz" -C "$stage" "$name/vendor" "$name/licenses"
package_dir="$stage/$name"
mkdir -p "$package_dir/docs"
cp -R -- server.py modelgate.py workflow.py workflow_runtime.py INSTALLATION.md install.sh README.md dist skills "$package_dir/"
tar -czf "$archive" -C "$stage" "$name"
(cd "$(dirname "$archive")" && sha256sum "$(basename "$archive")" > "$(basename "$archive").sha256")
printf '离线安装包 %s\n' "$archive"
