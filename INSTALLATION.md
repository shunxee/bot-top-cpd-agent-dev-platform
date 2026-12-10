# CPD Agent 平台安装与使用

适用于 SLES 15 SP7 x86_64。平台部署在一台 Linux 上位机，用户从 Windows 浏览器通过局域网访问。

## 1. 下载并离线安装

在有 GitHub 仓库权限的电脑上下载[离线安装包和 SHA-256 校验文件](https://github.com/shunxee/bot-top-cpd-agent-dev-platform/tree/offline-packages)，下载两个分卷（`.part-aa`、`.part-ab`）和 SHA-256 文件，将它们拷贝到部署机的同一目录。使用有权读取 CPD 和测试项目目录的普通 Linux 用户安装。部署机需要 Bash 和 OpenSSH 客户端。本包已包含 Python 3.11、Pillow、PyYAML、Pandoc 3.14、OpenCode 1.19.6 和前端构建产物。

在部署机上进入下载目录，执行以下命令。校验失败时，重新拷贝文件后再安装。

```bash
archive=bot_and_top_cpd_agent_develop_platform-sles15sp7-x86_64.tar.gz
cat "$archive.part-aa" "$archive.part-ab" > "$archive" &&
sha256sum -c "$archive.sha256" &&
  tar -xzf "$archive" &&
  cd bot_and_top_cpd_agent_develop_platform &&
  ./install.sh
```

安装脚本会在后台启动服务，并显示 Windows 浏览器访问地址和口令文件路径。默认监听 `0.0.0.0:3000`，确认部署机防火墙允许工位电脑访问该端口。默认安装目录为 `~/.local/share/bot_and_top_cpd_agent_develop_platform`。安装脚本用包内 wheel 离线安装 Pillow 和 PyYAML，无需访问 npm 或 PyPI。独立 Python 环境位于安装目录的 `vendor/python`，Pandoc 位于 `vendor/pandoc/bin/pandoc`。安装过程不更改系统 Python。

端口冲突时，可在安装命令前加 `CPD_PORT=3100`。用 `CPD_HOST` 指定监听 IP，用 `CPD_INSTALL_DIR` 指定绝对安装路径。默认 HTTP 用于受信任的局域网。如公司已签发证书，可在安装时同时设置 `CPD_TLS_CERT` 和 `CPD_TLS_KEY` 为可读的证书与私钥绝对路径，启用 HTTPS。在 Windows 浏览器中使用与证书一致的主机名访问。

## 2. 解锁并完成首次配置

1. 在 Windows 浏览器打开安装脚本显示的地址。点击右上角的锁图标，把部署机安装目录下 `data/access-token` 中的口令填入「工作区访问口令」。
2. 打开「设置」中的「模型配置」，编辑或新增模型源。需要密钥的接口请选择「API Key」并填入密钥，开放接口请选择「无需认证」。StarMind 默认 API 地址为 `http://models.sicarrier.com/v1`，可选模型为 `GLM5.3-Flash`、`deepseek` 和 `any`。部署机须能访问填写的 API 地址。
3. 点击「新建环境」，填写环境名称、上位机、CPD 项目和测试项目的绝对路径，以及 1–10 台下位机。上位机就是部署当前平台的机器时，勾选「使用平台部署机」。远端主机需要填写 SSH 地址、用户名和端口。
4. 保存后，从顶部「选择环境」切换到所需配置。完成模型设置和环境配置后，可以在工作台执行节点。

## 3. 日常使用

- **OpenCode 开发**。在「开发工作台」进入对应节点并点击「执行节点」。执行节点后，OpenCode 在部署机运行。页面显示 Agent 回复、模型发出的推理事件、工具调用及执行记录。WD2MD 即 SDFS2 Word 转 Markdown 技能。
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

新版会把启动脚本放在安装目录。停止服务后，可进入安装目录执行 `./install.sh` 重启，沿用部署时的端口和 TLS 参数。服务从安装目录启动，OpenCode 会话则使用实际节点的工作目录。

| 现象 | 检查 |
| --- | --- |
| Windows 打不开页面 | 核对安装脚本显示的地址和端口，检查部署机的 `data/server.log`、防火墙及局域网连通性。 |
| 页面可打开但无法解锁 | 确认读取了本次服务使用的安装目录下 `data/access-token`。 |
| OpenCode 无法启动或请求模型失败 | 确认已保存当前环境，CPD 和测试目录可读，并核对 ModelGate 地址、API Key、模型权限及部署机的内网连通性。 |
| SSH 连接失败 | 先以安装平台的 Linux 用户在部署机上测试目标的 SSH 地址、端口、凭据和 `known_hosts`。 |

离线安装和主要浏览器流程已在云端验证。公司内网 ModelGate、实际上下位机以及 SLES 15 SP7 实机需要现场验收。

## 5. 三节点 CPD 工作流

1. 在「技能库」上传 ZIP。压缩包须有一个带 `name` 的 `SKILL.md`，可同时包含其引用的脚本和资料。技能名不能与现有技能重复。上传后在节点的「执行技能」下拉框选用。技能按部署用户权限执行，请使用可信技能。
2. 在「开发工作台」打开「Word 转 Markdown」，上传 SDFS `.docx` 后点击「开始转换」。转换设置中的补充说明可选。页面可对照 Word 原文 PDF 和生成的 `requirements.md`，预览 PNG/JPEG/WebP/GIF 流程图，查看和下载 `.puml` 等 UML 源文件。Word 批注、嵌入式对象和图的实际识别效果取决于现场文档与技能。有「需要确认的需求」时，可选答案或填写文字后继续。
   Word 转 Markdown 节点固定使用内置 `wd2md`。安装脚本会在包内 Python 环境离线装好 Pillow 和 PyYAML，并把独立 Python 和 Pandoc 的绝对路径传给 Agent。

   阶段 1 后，运行卡显示图片缩略图和建议分类。用户可调整分类、只查看待判断图片，或点击「全部交给 Agent」。无图文档直接继续。平台通过内置 OpenCode 串行发送独立的图片附件会话，所选模型须支持图片输入。无法处理的图片请在验收时核对。阶段 2 后可下载验收报告和 `wd2md-delivery.zip`。阶段 2 完成后，在双栏比对中核对原文 PDF 和交付包中的 Markdown，结合验收报告检查图形与术语，再点击确认。平台将确认副本传给 CPD 自动开发节点。

3. 在「CPD 自动开发」选择技能并运行。请使用有初始提交且工作区干净的 CPD Git 项目。Agent 在配置的本地项目目录中工作，生成 `development.md`，不会自动提交或推送。
4. 在「出包、部署与 IT」保存用户确认的计划和命令。平台先让 Agent 生成 `release-plan.md`，再顺序执行配置的命令。每个阶段都是一组命令，每条命令用 argv 数组表达。以下文件名是示例，请换成实际的项目脚本。

```json
{
  "package": [["./package.sh"]],
  "deploy": [["./deploy.sh", "integration"]],
  "it": [["./run-it.sh"]]
}
```

出包和部署命令在 CPD 项目目录运行，IT 命令在测试项目目录运行。命令可通过 `CPD_PROJECT_DIR`、`CPD_TEST_DIR`、`CPD_OUTPUT_DIR` 和 `CPD_RELEASE_PLAN` 获取目录和计划文件。请将要显示在此节点的产物写入 `CPD_OUTPUT_DIR`。部署脚本连接现场设备前应按公司流程准备 SSH 凭据及主机指纹。命令失败即停止，节点不会进入可交付状态。

完成输入和配置后，也可在工作台明确确认部署，再使用「一键运行」。工作流按顺序执行，遇到澄清问题暂停，提交回答后继续。节点的「配置与运行」会实时显示 Agent 的回复、工具调用和流水线输出。环境配置页仍可单独打开 SSH 联调窗口。运行自动工作流前须先结束 SSH 会话。

IT 成功后可下载 `cpd-delivery.zip`，内含变更文件、跟踪文件的差异补丁和删除清单。若选用 Git 交付，在部署机 CPD 仓库预先配置 Git 身份、凭据和 remote；在页面输入 remote 名称与目标分支并确认。平台核对变更与 IT 通过时一致后才提交和推送。技能及工作流状态存放在 `data/`，更新前可随原数据备份。

### Word 节点的人工比对与清理

Word 转换完成后，平台调用部署机的 LibreOffice（`libreoffice` 或 `soffice`）生成原文 PDF。部署机可从公司离线介质安装 LibreOffice；也可以用 Windows Word 将同一文件另存为 PDF，从节点页面上传。PDF 和 Markdown 查看器随平台前端一同部署，无需公网服务。

在 Word 节点的「产物与比对」标签页查看原文 PDF 和生成的 Markdown。点击图片缩略图或放大按钮可预览，卡片和弹窗都能下载原图。双栏比对默认同步滚轮位移。按住 Shift 在某栏滚动可以单独微调，亦可关闭同步或拖动单栏滚动条。Markdown 可切换渲染和 Raw。确认的 Markdown 副本会作为 CPD 开发输入。自动工作流到此暂停，确认后再启动开发或继续在工作台一键运行。

三个工作流子页面都可点击「重新开始」。确认后清除选定节点及后续节点的运行记录和产物，保留原始 Word/PDF、节点配置以及业务项目中的文件。再次点击执行按钮开始新的运行。

在 Markdown 的 `[PENDING]` 图旁点击「重试此图」，平台会使用交付包里的原图重新分流和转写。页面显示视觉输入、节点识别、连线核对和组装进度。复杂长图会在保持原始像素的切片上识别。重试稿进入文档修订清单，认可并合并后才替换占位提示；原图会保留。只要还有技术图标为 `[PENDING]`，节点就显示「待补图」，补齐前不能确认文稿或开始 CPD 自动开发。

核对时，可在 Markdown 段落或表格旁点击「提出修改」，也可从「按图号修订 UML」选择图号。填写说明，按需提供 PDF 页码或上传不超过 1 MiB 的 PNG/JPEG 截图，然后点「生成修订稿」。图片修订按原图类型使用界面、时序图、普通图或复杂图规范。逐条查看差异并认可、补充或驳回，再点击「合并修改至 MD」。合并后通过「确认文稿无误」将更新后的文稿交给 CPD 开发。已合并修订会同步进入 Markdown、对应 UML、验收报告和交付 ZIP。若部署机的服务 PATH 中有 PlantUML，可检查并预览新版 UML 渲染图。其他环境仍可比对源码差异。

中间产物区域显示本次转换的临时文件数及总字节数。删除只清理该运行的 `word/intermediate/`，保留 Word、PDF、Markdown、最终图和确认记录。WD2MD 的阶段工作区也位于该目录，转换完成后才能清理，已生成的 WD2MD 交付 ZIP 会保留。

环境配置、项目文档和技能可从各自页面删除，操作前会要求确认。删除环境配置会保留源项目目录和历史工作流文件。WD2MD 为受保护技能。

模型设置支持保存多个 OpenAI 兼容 Chat Completions 模型源。通过「设为当前模型源」切换下一次执行使用的地址、模型 ID 和密钥，已运行的任务结束前无法切换。
