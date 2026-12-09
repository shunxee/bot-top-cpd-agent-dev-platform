#!/usr/bin/env bash
set -euo pipefail

package_dir="$1"
cache_dir="${CPD_RUNTIME_CACHE:-${TMPDIR:-/tmp}/cpd-bundled-cache}"
mkdir -p "$cache_dir" "$package_dir/vendor/python" "$package_dir/vendor/pandoc/bin" "$package_dir/licenses"

fetch() {
    local name="$1" url="$2" digest="$3" cached temporary
    cached="$cache_dir/$name"
    if [[ -f "$cached" ]] && printf '%s  %s\n' "$digest" "$cached" | sha256sum -c --status; then
        return
    fi
    temporary="$(mktemp "$cache_dir/download.XXXXXX")"
    if ! curl --retry 2 -fsSL "$url" -o "$temporary" ||
       ! printf '%s  %s\n' "$digest" "$temporary" | sha256sum -c --status; then
        rm -f -- "$temporary"
        printf '下载或校验失败：%s\n' "$name" >&2
        return 1
    fi
    mv -- "$temporary" "$cached"
}

python_release=20261208
python_url="https://github.com/astral-sh/python-build-standalone/releases/download/$python_release/cpython-3.11.18%2B$python_release-x86_64-unknown-linux-gnu-install_only_stripped.tar.gz"
fetch python.tar.gz "$python_url" c1f4fc504368f6dc26d486edf0a0ba49e5dbf0edaab4de11e66ff713df8c4203
tar -xzf "$cache_dir/python.tar.gz" --strip-components=1 -C "$package_dir/vendor/python"

pandoc_version=3.14
pandoc_url="https://github.com/jgm/pandoc/releases/download/$pandoc_version/pandoc-$pandoc_version-linux-amd64.tar.gz"
fetch pandoc.tar.gz "$pandoc_url" c5f4720cdefb3f7bdc5d07202ef579feef0d1370773c873804dd8fdaa8c4f1b8
tar -xOzf "$cache_dir/pandoc.tar.gz" "pandoc-$pandoc_version/bin/pandoc" > "$package_dir/vendor/pandoc/bin/pandoc"
chmod 755 "$package_dir/vendor/pandoc/bin/pandoc"

pillow=pillow-11.3.0-cp311-cp311-manylinux2014_x86_64.manylinux_2_17_x86_64.whl
pyyaml=pyyaml-6.0.3-cp311-cp311-manylinux2014_x86_64.manylinux_2_17_x86_64.manylinux_2_28_x86_64.whl
fetch "$pillow" "https://files.pythonhosted.org/packages/13/92/dcdd147ab02daf405387f0218dcf792dc6dd5b14d2573d40b4caeef01059/$pillow" 91da1d88226663594e3f6b4b8c3c8d85bd504117d043740a8e0ec449087cc494
fetch "$pyyaml" "https://files.pythonhosted.org/packages/71/60/917329f640924b18ff085ab889a11c763e0b573da888e8404ff486657602/$pyyaml" b8bb0864c5a28024fac8a632c443c87c5aa6f215c0b126c449ae1a150412f31d
mkdir -p "$package_dir/vendor/wheels"
cp -- "$cache_dir/$pillow" "$cache_dir/$pyyaml" "$package_dir/vendor/wheels/"

curl --retry 2 -fsSL "https://raw.githubusercontent.com/jgm/pandoc/$pandoc_version/COPYING.md" > "$package_dir/licenses/pandoc.txt"
cat > "$package_dir/licenses/word2md-runtime.txt" <<EOF
CPython 3.11.18 (Python Build Standalone $python_release)
Binary: $python_url
Build source: https://github.com/astral-sh/python-build-standalone/tree/$python_release
CPython source: https://www.python.org/downloads/release/python-31118/
Licenses: vendor/python

Pandoc $pandoc_version
Binary: $pandoc_url
Corresponding source and build definitions: https://github.com/jgm/pandoc/tree/$pandoc_version
Source archive: https://github.com/jgm/pandoc/archive/refs/tags/$pandoc_version.tar.gz
License: licenses/pandoc.txt

Pillow 11.3.0 and PyYAML 6.0.3
Licenses: the respective .dist-info directories under vendor/python/lib/python3.11/site-packages
EOF
