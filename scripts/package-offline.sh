#!/usr/bin/env bash
set -euo pipefail
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
name=bot_and_top_cpd_agent_develop_platform
archive="${1:-$root/${name}-sles15sp7-x86_64.tar.gz}"
[[ "$archive" = /* ]] || archive="$root/$archive"
export npm_config_cache="${npm_config_cache:-${TMPDIR:-/tmp}/cpd-npm}"
stage="$(mktemp -d)"
trap 'rm -rf -- "$stage"' EXIT
package_dir="$stage/$name"
mkdir -p "$package_dir"/{vendor,docs,licenses}
npm ci --no-audit --no-fund
npm run build
bash "$root/scripts/bundle-word2md-runtime.sh" "$package_dir"
engine_version=1.19.6
npm pack "opencode-linux-x64-baseline@$engine_version" --pack-destination "$stage"
tar -xOzf "$stage/opencode-linux-x64-baseline-$engine_version.tgz" package/bin/opencode >"$package_dir/vendor/opencode"
chmod 755 "$package_dir/vendor/opencode"
curl -fsSL "https://raw.githubusercontent.com/anomalyco/opencode/v$engine_version/LICENSE" >"$package_dir/licenses/opencode.txt"
for dependency in react react-dom scheduler lucide-react @xterm/xterm @xterm/addon-fit; do
    cp "node_modules/$dependency/LICENSE" "$package_dir/licenses/${dependency##*/}.txt"
done
for dependency in react-dropdown-menu react-tabs; do
    cp "node_modules/@radix-ui/$dependency/LICENSE" "$package_dir/licenses/radix-$dependency.txt"
done
cp node_modules/pdfjs-dist/LICENSE "$package_dir/licenses/pdfjs-dist.txt"
cp node_modules/react-markdown/license "$package_dir/licenses/react-markdown.txt"
cp node_modules/remark-gfm/license "$package_dir/licenses/remark-gfm.txt"
cp -R -- server.py modelgate.py workflow.py workflow_runtime.py INSTALLATION.md install.sh README.md dist skills "$package_dir/"
tar -czf "$archive" -C "$stage" "$name"
(cd "$(dirname "$archive")" && sha256sum "$(basename "$archive")" > "$(basename "$archive").sha256")
printf '离线包 %s\n' "$archive"
