# WD2MD 人工介入节点操作手册（共 3 处 · 项目级 Skill 版）

> **CPD 平台内运行**：平台自动传入路径。阶段 1 完成后，用户在网页看缩略图，可采纳预选、修改任意图片分类，或将任意图片（包括全部图片）交给 Agent。无图时直接继续。分流表是运行内部文件，无需下载、填写或上传。平台用 OpenCode 图片附件启动串行独立会话完成分类和转写，主控会话只读文本。无法识别的图保留原图并在验收报告标出。最终 PDF 和 Markdown 比对仍须确认。下文的手工 CSV 和视觉操作适用于脱离 CPD 平台单独运行。

本文档为 WD2MD v1.2 两段式全流程中人工介入的 3 个卡点标准操作清单。
文中 `<SKILL_DIR>` 指当前项目内放置的 `wd2md` 技能目录（如 `<项目根目录>\.opencode\skills\wd2md` 或 StarMind 项目级 `skills\wd2md`），`<WORK_ROOT>` 指当前项目工作区根目录。

---

## 卡点 1：体检确认与缩略图打标（阶段 1 暂停后，约 5 分钟，必做）
1. **核对阶段 1 体检报告**：
   - 若 `need_convert > 0`（真实 `.emf`/`.wmf`/`.svg` 矢量图或损坏图）：本地转为高清 PNG 放入 `<WORK_ROOT>/work/<DOC_ID>/ai_images/` 并同步更新状态。
   - 若原 `.docx` 查出含业务内容的 Word 原生形状（`wsp/shape/group`）或 `SmartArt`（`dgm:relIds`）：打开 Word 对应章节截图补录（纯封面横线/装饰框直接忽略）。
2. **肉眼快速填写 `<WORK_ROOT>/work/<DOC_ID>/triage.csv`**：
   - 打开 `<WORK_ROOT>/work/<DOC_ID>/ai_images/`（资源管理器视图切换为**“超大图标”**），对照打开 `<WORK_ROOT>/work/<DOC_ID>/triage.csv`。
   - 在 `route` 列填入以下 5 个值之一后保存（全部 `skip?` 也必须明确改为 `skip` 或实际路由）：
     - `fast`：常规架构图、组件图、流程图、状态图，以及 ≤15 类的模块接口类图
     - `seq`：带纵向生命线与横向消息的 UML 时序图（走头部自解释、去掉下方缩写映射表）
     - `dense`：多层嵌套、跨层交叉连线极密的高密度架构/组件/类图（走 Pass 1–3）
     - `ui`：软件操作界面、参数配置弹窗、状态监控截图
     - `skip`：装饰图标、公司 Logo、页眉线条及确认丢弃的 `skip_candidate`
3. 保存 `triage.csv` 后，指令 Agent 启动**阶段 2**。

---

## 卡点 2：关键 `[TBD]` 局部补读（按需，约 5 分钟）
仅针对核心架构图上确实影响理解的 `[TBD]` 执行（无关小字直接放过）：
1. 在项目根目录的 PowerShell 中设置技能与工作区变量后，按 0~1 比例坐标（或绝对像素坐标）离线裁出 1:1 原分辨率局部图：
   ```powershell
   [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
   $env:PYTHONUTF8 = "1"
   $env:WD_WORK_ROOT = (Get-Location).Path
   $env:WD_SKILL_DIR = "<项目内 wd2md 技能目录路径>"   # 例如 "$env:WD_WORK_ROOT\.opencode\skills\wd2md"
   $env:WD_DOC       = "<DOC_ID>"

   py -3.9 "$env:WD_SKILL_DIR\scripts\process_images.py" --doc-dir "$env:WD_WORK_ROOT\work\$env:WD_DOC" --crop "Fxxx:x1,y1,x2,y2"
   ```
2. 新开零历史空白会话，按 `<SKILL_DIR>/prompts/diagram/diagram_crop.md` 读取 `<WORK_ROOT>/work/<DOC_ID>/ai_images/Fxxx_crop01.png` 输出 `<WORK_ROOT>/work/<DOC_ID>/analysis/Fxxx/patch_crop01.md`。
3. 新开纯文本零历史空白会话，按 `<SKILL_DIR>/prompts/diagram/diagram_pass3.md`（严禁读图）合并重装 `raw_replies/Fxxx.md`，再运行门禁与发布脚本刷新成品：
   ```powershell
   py -3.9 "$env:WD_SKILL_DIR\scripts\lint_replies.py" --doc-dir "$env:WD_WORK_ROOT\work\$env:WD_DOC"
   py -3.9 "$env:WD_SKILL_DIR\scripts\finalize.py" --doc-dir "$env:WD_WORK_ROOT\work\$env:WD_DOC" --output-dir "$env:WD_WORK_ROOT\output" --prune-config "$env:WD_SKILL_DIR\config\prune_sections.yaml" --force
   ```

---

## 卡点 3：渲染抽检、裁剪复核与术语定稿（阶段 2 完成后，约 10 分钟，必做）
1. **核对审校报告 `<WORK_ROOT>/output/<DOC_ID>/review_report.md`**：
   - 确认所有非 `skip` 图全部成功回填，无意外 `[PENDING]` 与语法告警。
   - 快速扫一眼 `## 已裁剪非功能章节清单`，确认被裁剪的均为相关责任人、修订记录、审批签字等行政噪声，无业务章节误删。
2. **抽检最终文档渲染效果**：
   - 在本地 PlantUML 预览插件中通览 `<WORK_ROOT>/output/<DOC_ID>/document.md`：核对图表 100% 正常渲染（无 Syntax Error、无标签混入 `' EAxx`）、时序图下方无多余缩写映射表、UI 截图紧跟规约表。
3. **术语核验定稿**：
   - 核验 `<WORK_ROOT>/work/<DOC_ID>/glossary_draft.yaml` 的 6 字段合规性、同名分域条目与 `canonical_zh`/`canonical_en`，确认无误后归档定稿。
