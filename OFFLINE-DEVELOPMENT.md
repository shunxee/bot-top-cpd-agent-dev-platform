# CPD 平台离线开发

开发包适用于 SLES 15 SP7 x86_64，包含源码快照、Node.js 22、npm 缓存和已打包的运行依赖。需要 Bash、tar、gzip 和 sha256sum。

从 GitHub 下载开发包时，将 `offline-development-artifacts/` 下的全部 `.part-*` 分卷和 `.sha256` 文件放到同一目录，再执行以下命令。

```bash
archive=cpd-offline-dev-sles15sp7-x86_64.tar.gz
cat "$archive".part-* > "$archive" &&
sha256sum -c "$archive.sha256" &&
tar -xzf "$archive"
```

验证 SHA-256 后解压，进入 `cpd-offline-dev/source`。在这里修改源码并执行以下任一命令。

```bash
# 只构建前端，输出 source/dist
./scripts/rebuild-offline.sh --build-only

# 构建并生成新的离线安装包，输出到 cpd-offline-dev/
./scripts/rebuild-offline.sh
```

重新打包会用开发包内的 Python、Pandoc、OpenCode、wheel 和许可证组装当前源码。生成的安装包可按 INSTALLATION.md 中的步骤解压和安装。只修改源码时可重复使用同一开发包。修改 package.json 或 package-lock.json 引入缓存之外的包时，需在联网环境重新生成开发包并带入内网。

开发包维护者可在联网的 Linux x86_64 环境执行 `scripts/package-offline-dev.sh 已验证的安装包.tar.gz 输出开发包.tar.gz`。
