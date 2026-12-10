# WD2MD 新文档全流程 — 阶段 1：初始化与资产体检（项目级 Skill 版）

> **CPD 平台内运行**：平台直接运行 prepare.py 和 process_images.py，自动记录矢量媒体、嵌入对象和原生形状标记，并生成体检报告。术语初抽属于下文的独立运行流程。阶段 1 完成后，用户在网页看缩略图，可采纳预选、修改任意图片分类，或将任意图片（包括全部图片）交给 Agent。无图时直接继续。分流表是运行内部文件，无需下载、填写或上传。平台用 OpenCode 图片附件启动串行独立会话完成分类和转写，主控会话只读文本。无法识别的图保留原图并在验收报告标出。最终 PDF 和 Markdown 比对仍须确认。下文的手工 CSV 和视觉操作适用于脱离 CPD 平台单独运行。

## 0. 运行参数（启动先解析环境变量）
- **技能根目录 `$env:WD_SKILL_DIR`**：当前已加载的 `wd2md/SKILL.md` 所在的绝对目录（只读，含 `scripts/`、`config/`、`prompts/`、`references/`）
- **项目工作区 `$env:WD_WORK_ROOT`**：用户传入的 `work_root`（未传则取当前打开的项目根目录 `(Get-Location).Path`）
- **原始 Word 路径 `$env:WD_DOCX`**：`<完整 .docx 路径>`
- **目标文档 ID `$env:WD_DOC`**：`<DOC_ID>`（文档工作目录为 `$env:WD_WORK_ROOT\work\$env:WD_DOC`）
- **Pandoc 路径 `$env:WD_PANDOC`**：用户传入的 `pandoc_bin`（未传时优先探测系统 `PATH` 中的 `pandoc`，其次回退 `D:\Tools\pandoc\pandoc.exe`）

## 1. 编排红线
1. **本阶段严禁读取任何图片**；严禁修改 `<SKILL_DIR>/scripts/*.py`、`<SKILL_DIR>/config/*.yaml`、`<SKILL_DIR>/prompts/**/*.md` 及只读目录 `assets/`。
2. `prepare.py` 的 `--work-dir` 固定传工作区下的 `work` 根目录（`"$env:WD_WORK_ROOT\work"`），禁止传具体 `<DOC_ID>` 子目录。
3. PowerShell 调用 Python 3.9 处理含中文路径时，一律先设：
   ```powershell
   [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
   $env:PYTHONUTF8 = "1"
   ```
   并通过 `$env:WD_SKILL_DIR` / `$env:WD_WORK_ROOT` / `$env:WD_DOCX` / `$env:WD_DOC` 环境变量传路径。
4. 完成全部步骤后立即暂停等待人工填写 `triage.csv`（人工卡点 1）。

## 2. 执行步骤（严格串行）
1. **解包与图像预处理**：
   - 运行（如参数名有差异先 `-h` 核对）：
     ```powershell
     py -3.9 "$env:WD_SKILL_DIR\scripts\prepare.py" --input "$env:WD_DOCX" --work-dir "$env:WD_WORK_ROOT\work" --doc-id "$env:WD_DOC" --pandoc-bin "$env:WD_PANDOC"
     py -3.9 "$env:WD_SKILL_DIR\scripts\process_images.py" --doc-dir "$env:WD_WORK_ROOT\work\$env:WD_DOC"
     ```
   - 统计 `image_manifest.csv` 的 `status` 分布，确认 `ai_images/` 无残留临时子目录。
2. **原 `.docx` 漏图体检**：
   - 用只读 Python 3.9 透视 `.docx` 压缩包：统计 `word/media/` 后缀、矢量文件（`.emf/.wmf/.emz/.wmz/.svg`）及 `word/embeddings/`；过滤 `Fallback` 节点后，按章节列出所有含 Word 原生形状（`wsp/shape/group`）或 `SmartArt`（`dgm:relIds`）的内容块（章节、形状数、是否同块含图、文本摘要）。
3. **生成人工分流表 `$env:WD_WORK_ROOT\work\<DOC_ID>\triage.csv`**：
   - 保持 `image_manifest.csv` 12 列契约不变，另生成 UTF-8 BOM 编码的 `triage.csv`，列头：`image_id,status,orig_width,orig_height,orig_size_kb,ai_file,context_hint,route,notes`。
   - `context_hint` 从 `source.md` 锚点前后各摘 1 行标题/图题（截断至 50 字）；仅 `skip_candidate` 在 `route` 预填 `skip?`，其余留空。
4. **纯文本术语抽取**：
   - 拉起 1 个**纯文本零历史子会话**（或按宿主机制执行纯文本抽取），严格按 `<SKILL_DIR>/prompts/extract_glossary.md` 处理 `<WORK_ROOT>/work/<DOC_ID>/source.md`（正文过长则按大章节分块抽取后去重合并）并落盘至 `<WORK_ROOT>/work/<DOC_ID>/glossary_draft.yaml`。
   - 返回主会话用 `py -3.9` 执行 `yaml.safe_load` 校验语法合法性并统计条目数与覆盖域数。
5. **输出《阶段 1 体检报告》并暂停**：
   - 汇总图片 `status` 分布（列出全部 `need_convert`）、原生形状/矢量体检清单、术语 YAML 校验结果及前 5 条样例，给出 `ai_images/` 与 `triage.csv` 的完整路径提示人工执行**卡点 1**打标。
