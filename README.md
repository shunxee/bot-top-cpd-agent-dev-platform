# bot_and_top_cpd_agent_develop_platform

面向单人使用的 CPD Agent 开发平台。Windows 浏览器通过局域网访问部署在上位机的 React 工作台。Python 标准库服务管理 SQLite、文档、OpenCode Linux TUI 和交互式 OpenSSH 会话。

## 下载和使用

- [安装与使用指南](INSTALLATION.md)
- [离线安装包与 SHA-256 校验文件](https://github.com/shunxee/bot-top-cpd-agent-dev-platform/tree/offline-packages)

## SLES 15 SP7 一键离线安装

交付包面向 Linux x86_64。目标机预装 包内 Python 3.11（含 sqlite3、ssl 和 termios）、OpenSSH 客户端，使用可访问业务目录的普通 Linux 用户安装。前端构建产物和 OpenCode 1.19.6 二进制随包提供，安装时无需 Node.js、npm、pip 或外部镜像源。

将压缩包及同名 SHA-256 文件拷到部署机后执行：

```bash
archive=bot_and_top_cpd_agent_develop_platform-sles15sp7-x86_64.tar.gz
cat "$archive.part-aa" "$archive.part-ab" > "$archive"
sha256sum -c bot_and_top_cpd_agent_develop_platform-sles15sp7-x86_64.tar.gz.sha256
tar -xzf bot_and_top_cpd_agent_develop_platform-sles15sp7-x86_64.tar.gz
cd bot_and_top_cpd_agent_develop_platform
./install.sh
```

安装脚本启动后台服务并显示局域网地址。默认监听 TCP 3000，Windows 访问需要部署机防火墙允许该端口。可用 `CPD_PORT`、`CPD_HOST` 和 `CPD_INSTALL_DIR` 指定端口、监听地址和安装目录。默认目录为 `~/.local/share/bot_and_top_cpd_agent_develop_platform`。有公司签发的证书时，可在安装前设置 `CPD_TLS_CERT` 和 `CPD_TLS_KEY` 为证书及私钥的绝对路径，安装脚本会启用 HTTPS。默认 HTTP 供受信任的局域网使用。

点击网页右上角的锁图标，输入部署机 `data/access-token` 文件中的口令。进程在本次系统运行期后台运行。如需开机启动，可由现场管理员将 `python3 <安装目录>/server.py --host 0.0.0.0 --port 3000` 作为同一普通用户的 systemd 服务配置，必要时带上 `--cert` 和 `--tls-key`。更新时，先使用 `data/server.pid` 停止该平台进程，再运行新版安装脚本。平台数据和上传资料保存在 `data/` 和 `docs/`。

## 初始化及使用

1. 在模型设置输入内部 ModelGate API Key。StarMind 默认地址为 `http://models.sicarrier.com/v1`，可选 GLM5.3-Flash、deepseek、any。三个模型均配置 256000 上下文、8192 输出上限、文本与图像输入以及 off、low、medium、high 推理变体，实际支持的变体由内部服务决定。
2. 保存至少一套环境。每套包括一台上位机、1–10 台下位机以及上位机的 CPD 和测试项目绝对路径。可以保存并切换多套环境。
3. 为本机上位机启动 OpenCode 时，TUI 在 CPD 项目目录打开。测试目录及 docs 目录作为工作区指令传入，下方业务技能通过 OpenCode skills 路径加载。OpenCode 编辑、Shell 命令和额外目录访问使用审批配置。
4. 在环境配置页点击目标的 SSH 按钮，即可通过 Windows 浏览器使用部署机发起的 SSH 终端。平台遵循部署用户的 OpenSSH 配置，并要求目标主机的可信主机密钥已记录在部署用户的 known_hosts。SSH 使用部署用户可用的密钥，或由用户在终端输入密码。远端上位机可在 SSH 终端手动访问项目和运行命令。内置 OpenCode 进程运行在部署机，需要其能够直接读取项目目录。如需对远端项目使用内置 TUI，可按公司提供的方式挂载 CPD 和测试目录到部署机，然后使用挂载路径建立本机工作环境。
5. 在项目文档页上传文件到 docs 目录。支持每个文件最多 20 MiB。用户可从工作台下载已上传的文档。

内置 OpenCode 使用随二进制提供的 OpenAI-compatible SDK 连接本地回环转发服务，后者按配置访问 ModelGate。遇到 HTTP 408、429、500、502、503 或 504 时，转发服务在输出前最多重试 100 次，退避初始 1 秒，上限 30 秒，抖动比例 0.2。已开始向 TUI 传输的响应由客户端处理。ModelGate 请求需要部署机能访问公司内部服务。密钥由部署用户的私有 SQLite 数据库保存。

## 源码和构建

- `web/` 为 React 工作台、响应式样式和 xterm.js 前端。
- `server.py` 为 Python/SQLite API 及 PTY 管理，`modelgate.py` 为流式转发和重试。
- `skills/` 包含 WD2MD（SDFS2 Word 转 Markdown）、CPD 开发与出包部署技能。
- `docs/` 用于本地用户文件，业务仓库及业务命令由现场配置提供。

有网络的构建机使用 Node.js 20.19+ 或 22.12+，运行 `./scripts/package-offline.sh /绝对路径/交付包名.tar.gz`。脚本构建 React、封装固定版本的 OpenCode、Python、Pillow、PyYAML 和 Pandoc，并生成校验文件。生成包时不纳入已上传的文档、SQLite 或业务代码。
