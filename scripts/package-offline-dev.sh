#!/usr/bin/env bash
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
runtime="$(realpath "${1:?请传入已验证的离线安装包路径}")"
archive="$(realpath -m "${2:?请传入离线开发包输出路径}")"
stage="$(mktemp -d)"
trap 'rm -rf -- "$stage"' EXIT
kit="$stage/cpd-offline-dev"
mkdir -p "$kit/source" "$kit/build-tools/node"

node_version=v22.22.0
node_archive="node-$node_version-linux-x64.tar.xz"
node_url="https://nodejs.org/dist/$node_version"
curl -fsSL "$node_url/$node_archive" -o "$stage/$node_archive"
curl -fsSL "$node_url/SHASUMS256.txt" -o "$stage/SHASUMS256.txt"
(cd "$stage" && awk -v name="$node_archive" '$2 == name' SHASUMS256.txt | sha256sum -c -)
tar -xJf "$stage/$node_archive" -C "$kit/build-tools/node" --strip-components=1
cp -- "$runtime" "$kit/build-tools/runtime.tar.gz"

cd "$root"
git ls-files -z -- . ':(exclude)offline-development-artifacts/**' | tar --null -T - -cf - | tar -xf - -C "$kit/source"
cp -- scripts/rebuild-offline.sh scripts/package-offline-dev.sh "$kit/source/scripts/"
cp -- OFFLINE-DEVELOPMENT.md "$kit/source/"
export PATH="$kit/build-tools/node/bin:$PATH"
cd "$kit/source"
npm ci --cache "$kit/build-tools/npm-cache" --no-audit --no-fund
rm -rf -- node_modules "$kit/build-tools/npm-cache/_logs"
tar -czf "$archive" -C "$stage" cpd-offline-dev
(cd "$(dirname "$archive")" && sha256sum "$(basename "$archive")" > "$(basename "$archive").sha256")
printf '离线开发包 %s\n' "$archive"
