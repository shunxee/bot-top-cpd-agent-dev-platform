# CPD 平台离线开发

开发包适用于 SLES 15 SP7 x86_64，包含源码快照、Node.js 22、npm 缓存和已打包的运行依赖。需要 Bash、tar、gzip 和 sha256sum。

从 GitHub 下载开发包时，将 `offline-development-artifacts/` 下的全部 `.part-*` 分卷和 `.sha256` 文件放到同一目录，再执行以下命令。

```bash
archive=cpd-offline-dev-sles15sp7-x86_64.tar.gz
cat "$archive".part-* > "$archive" &&
sha256sum -c "$archive.sha256" &&
tar -xzf "$archive"
```

验证 SHA-256 后解压，进入 `cpd-offline-dev/source`。在这里修改源码。日常改前端可以启动 Vite，正式交付时再运行完整打包。

## 日常前端热更新

先确认平台后端已启动。让 Windows 浏览器从局域网访问开发页时，在 Linux 运行：

```bash
CPD_DEV_HOST=0.0.0.0 ./scripts/rebuild-offline.sh --dev
```

用浏览器打开 `http://Linux部署机IP:5173`。修改 `web/` 下的 React 组件或样式，保存后 Vite 会热更新。首次启动用包内 npm 缓存安装依赖，后续启动会复用已安装依赖。省略 `CPD_DEV_HOST` 时只监听本机。开发端口可用 `CPD_DEV_PORT` 调整。

开发页将 `/api` 代理到 `http://127.0.0.1:3000`。如果后端使用其他端口，可设置 `CPD_DEV_API=http://127.0.0.1:实际端口`。开发页的保存、删除和运行操作会作用于连接的后端。只调页面时可开启演示模式。改 Python 后端时需重启相应后端服务。

## 正式构建与打包

```bash
# 只构建前端，输出 source/dist
./scripts/rebuild-offline.sh --build-only

# 构建并生成新的离线安装包，输出到 cpd-offline-dev/
./scripts/rebuild-offline.sh
```

重新打包会用开发包内的 Python、Pandoc、OpenCode、wheel 和许可证组装当前源码。生成的安装包可按 INSTALLATION.md 中的步骤解压和安装。只修改源码时可重复使用同一开发包。修改 package.json 或 package-lock.json 引入缓存之外的包时，需在联网环境重新生成开发包并带入内网。

开发包维护者可在联网的 Linux x86_64 环境执行 `scripts/package-offline-dev.sh 已验证的安装包.tar.gz 输出开发包.tar.gz`。
