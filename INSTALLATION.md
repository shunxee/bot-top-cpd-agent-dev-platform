# CPD Agent 平台安装与使用

适用于 SLES 15 SP7 x86_64。平台部署在一台 Linux 上位机，用户从 Windows 浏览器通过局域网访问。

## 1. 下载并离线安装

在有 GitHub 仓库权限的电脑上下载[离线安装包和 SHA-256 校验文件](https://github.com/shunxee/bot-top-cpd-agent-dev-platform/tree/offline-packages)，将两个文件拷贝到部署机的同一目录。使用有权读取 CPD 和测试项目目录的普通 Linux 用户安装。部署机需要 Python 3.6 或更新版本（含 `sqlite3`、`ssl` 和 `termios`）、OpenSSH 客户端和 Bash。OpenCode 1.19.6 和前端构建产物已随包提供。

在部署机上进入下载目录，执行以下命令。校验失败时，重新拷贝文件后再安装。

```bash
archive=bot_and_top_cpd_agent_develop_platform-sles15sp7-x86_64.tar.gz
sha256sum -c "$archive.sha256" &&
  tar -xzf "$archive" &&
  cd bot_and_top_cpd_agent_develop_platform &&
  ./install.sh
```

安装脚本会在后台启动服务，并显示 Windows 浏览器访问地址和口令文件路径。默认监听 `0.0.0.0:3000`，确认部署机防火墙允许工位电脑访问该端口。默认安装目录为 `~/.local/share/bot_and_top_cpd_agent_develop_platform`。安装过程无需访问 npm 或 PyPI。

端口冲突时，可在安装命令前加 `CPD_PORT=3100`。用 `CPD_HOST` 指定监听 IP，用 `CPD_INSTALL_DIR` 指定绝对安装路径。默认 HTTP 用于受信任的局域网。如公司已签发证书，可在安装时同时设置 `CPD_TLS_CERT` 和 `CPD_TLS_KEY` 为可读的证书与私钥绝对路径，启用 HTTPS。在 Windows 浏览器中使用与证书一致的主机名访问。

## 2. 解锁并完成首次配置

1. 在 Windows 浏览器打开安装脚本显示的地址。点击右上角的锁图标，把部署机安装目录下 `data/access-token` 中的口令填入「工作区访问口令」。
2. 打开「模型设置」，进入「编辑设置」，填入公司内部 ModelGate API Key。StarMind 默认 API 地址为 `http://models.sicarrier.com/v1`，可选模型为 `GLM5.3-Flash`、`deepseek` 和 `any`。部署机须能访问填写的 API 地址。
3. 点击「新建环境」，填写环境名称、上位机、CPD 项目和测试项目的绝对路径，以及 1–10 台下位机。上位机就是部署当前平台的机器时，勾选「使用平台部署机」。远端主机需要填写 SSH 地址、用户名和端口。
4. 保存后，从顶部「选择环境」切换到所需配置。工作台的两个配置项都已完成时，可以启动会话。

## 3. 日常使用

- **OpenCode 开发**。在「开发工作台」点击「启动会话」。内置 TUI 在部署机上的 CPD 项目目录中运行，并可按会话审批配置访问测试目录和文档。技能库提供 SDFS2 软件设计文档转 Markdown、CPD 项目开发、出包与部署。
- **SSH 联调**。打开「环境配置」，点击目标主机的「SSH」按钮。连接由平台部署机发起，使用部署用户的 OpenSSH 配置。首次连接前，按公司流程核对主机指纹并将可信密钥录入该用户的 `known_hosts`。平台每次运行一个终端会话，切换到另一类会话前先点击「结束会话」。
- **远端项目**。可以在 SSH 终端操作远端上位机。若要使用内置 OpenCode 开发远端项目，先按公司流程将相关目录挂载到部署机，再以部署机模式配置挂载后的绝对路径。
- **项目文档**。进入「项目文档」上传和下载资料。单个上传文件最大 20 MiB，落盘位置为安装目录下的 `docs/`。

## 4. 停止、更新与排查

后台服务在本次系统运行期持续运行。停止或更新前，先核对 `data/server.pid` 中记录的是当前平台服务进程。默认路径的检查与停止命令如下，自定义安装路径时替换第一行。

```bash
platform_dir="$HOME/.local/share/bot_and_top_cpd_agent_develop_platform"
pid="$(cat "$platform_dir/data/server.pid")"
ps -p "$pid" -o args=
```

确认输出指向该安装目录的 `server.py` 后，运行 `kill "$pid"`。更新时，从新包解压目录重新执行 `./install.sh`，沿用原安装路径及端口等安装参数。备份安装目录的 `data/` 和 `docs/` 可保留配置、口令和上传文件。数据库包含 ModelGate 密钥，备份应由部署用户妥善保管。

| 现象 | 检查 |
| --- | --- |
| Windows 打不开页面 | 核对安装脚本显示的地址和端口，检查部署机的 `data/server.log`、防火墙及局域网连通性。 |
| 页面可打开但无法解锁 | 确认读取了本次服务使用的安装目录下 `data/access-token`。 |
| OpenCode 无法启动或请求模型失败 | 确认已保存当前环境，CPD 和测试目录可读，并核对 ModelGate 地址、API Key、模型权限及部署机的内网连通性。 |
| SSH 连接失败 | 先以安装平台的 Linux 用户在部署机上测试目标的 SSH 地址、端口、凭据和 `known_hosts`。 |

离线安装和主要浏览器流程已在云端验证。公司内网 ModelGate、实际上下位机以及 SLES 15 SP7 实机需要现场验收。
