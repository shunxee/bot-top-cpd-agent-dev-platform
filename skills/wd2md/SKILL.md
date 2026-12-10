---
name: wd2md
description: >-
  WD2MD v1.2 通用项目级技能：将 Word (.docx) 或存量 Markdown 转换为 AI 友好的 Markdown 交付包（适配 StarMind / OpenCode 项目级加载）。
  当用户要求转换新 Word 技术文档、执行 WD2MD 阶段 1（拆包/漏图体检/生成 triage.csv/术语初抽）、
  阶段 2（按打标表串行派发零历史视觉会话/PlantUML与UI规约转写/语法门禁/非功能章节裁剪发布）
  或局部 --crop 补读与复核时触发。
---

# WD2MD v1.2 通用项目级编排技能（薄入口调度壳）

> **CPD 平台内运行**：平台直接调用 Python 和 Pandoc 提取文档、预处理图片并生成体检报告，术语初抽属于独立运行的扩展步骤。阶段 1 完成后，用户在网页看缩略图，可采纳预选、修改任意图片分类，或将任意图片（包括全部图片）交给 Agent。无图时直接继续。分流表是运行内部文件，无需下载、填写或上传。平台用 OpenCode 图片附件启动串行独立会话完成分类和转写，主控会话只读文本。无法识别的图保留原图并在验收报告标出。最终 PDF 和 Markdown 比对仍须确认。下文的编排红线、手工 CSV 和视觉操作适用于脱离 CPD 平台单独运行。
> 平台的复杂图首次转换和单图补生成共用原像素重叠切片。节点识别与连线核对独立执行，单片通过后由平台保存，失败时可从缓存续跑。模型返回 JSON，平台校验并写入原子回复。通过图片分流后，平台负责同步跳过标记、运行全篇校验并生成交付物。平台保留正文各章节供原文比对。


> **定位**：本目录（`wd2md/`）遵循通用自包含 Agent Skill 规范，内置运行所需的 `scripts/`、`config/`、`prompts/` 与 `references/`。直接放入任意项目目录（如 OpenCode 的 `<项目根目录>/.opencode/skills/wd2md/` 或 StarMind 的项目级 `skills/wd2md/` 目录）即可被识别加载，**无需安装到全局目录，不绑定固定仓库路径**。
> **严禁向视觉子会话灌入本文件或长篇多阶段规范**。

## 0. 路径解耦约定（项目级自包含核心）
本技能严格区分**只读技能目录**与**当前项目工作区**：
- **`<SKILL_DIR>`（只读技能根目录）**：当前加载的本 `SKILL.md` 所在的绝对目录（包含 `scripts/`、`config/`、`prompts/`、`references/`）。所有脚本、默认配置、原子 Prompt 与参考手册**一律相对 `<SKILL_DIR>` 解析**。
- **`<WORK_ROOT>`（项目任务工作区根目录）**：默认取当前项目根目录（也可在启动 Prompt 中用 `work_root` 显式指定），用于存放 `work/<DOC_ID>/` 与 `output/<DOC_ID>/`。
- **`<PANDOC_BIN>`（Pandoc 路径）**：优先使用启动 Prompt 传入的 `pandoc_bin`；未传入时默认探测系统 `PATH` 中的 `pandoc`（如未入 PATH 可回退 `D:\Tools\pandoc\pandoc.exe`）。

## 1. 不可违背的编排红线（最高优先级）
1. **主控会话严禁读图**：主会话只负责脚本调度、体检、`triage.csv` 校验、子会话派发、静态门禁与纯文本修错，**绝不读取任何图片**。
2. **一图一零历史隔离串行**：每次读图必须由**独立、零历史上下文会话**执行（并发 = 1）；若当前宿主（如部分 StarMind 配置）不支持自动拉起隔离视觉子会话，主控完成前置校验与排单后立即暂停，按批输出单图短指令交由人工在新空白视觉会话中逐张执行。
3. **单次读图仅加载 1 份 ≤50 行原子 Prompt**：严禁把多阶段规范混入同一会话；所有读图统一走 `<WORK_ROOT>/work/<DOC_ID>/ai_images/`，严禁回退 `assets/` 或调用脚本切图/缩放。
4. **核心资产只读**：严禁修改 `<SKILL_DIR>/scripts/*.py`、`<SKILL_DIR>/config/*.yaml`、`<SKILL_DIR>/prompts/**/*.md` 以及 `<WORK_ROOT>/work/<DOC_ID>/source.md` 与 `assets/`；`prepare.py` 的 `--work-dir` 固定传 `<WORK_ROOT>/work`（不传 `<DOC_ID>` 子目录）。
5. **Windows 中文路径安全**：PowerShell 调 `py -3.9` 前一律设置 `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8` 与 `$env:PYTHONUTF8 = "1"`，路径经 `$env:WD_SKILL_DIR` / `$env:WD_WORK_ROOT` / `$env:WD_DOCX` / `$env:WD_DOC` 传递。

## 2. 两段式流程与 3 处人工介入卡点
```text
[输入 .docx + DOC_ID (+ 可选 work_root / pandoc_bin)]
  │
  ▼ 阶段 1（读 <SKILL_DIR>/references/stage1_init.md，全程禁读图）
    prepare.py → process_images.py → .docx 漏图体检 → 生成 triage.csv → 纯文本术语初抽
  │
  ▼ 🛑 人工卡点 1（必做，约 5 分钟，见 <SKILL_DIR>/references/human_checkpoints.md）
    处置 need_convert / 原生形状补图；开 ai_images/ 超大图标填完 triage.csv 的 route 列
  │
  ▼ 阶段 2（读 <SKILL_DIR>/references/stage2_convert.md，每 10 张一批滚动校验发布）
    校验 triage.csv → 同步 skip → 串行派发零历史单图会话 → lint_replies.py → finalize.py --prune-config
  │
  ▼ 🟡 人工卡点 2（按需，约 5 分钟）：关键 [TBD] 离线 --crop + diagram_crop.md 补读 + diagram_pass3.md 重装
  ▼ 🛑 人工卡点 3（必做，约 10 分钟）：复核 review_report.md（含已裁剪章节）、抽检渲染与术语定稿
```

## 3. 子会话原子 Prompt 唯一路由表（主控派发查表）
> 派发子会话或输出单图短指令时，主控将 `<SKILL_DIR>` 与 `<WORK_ROOT>` 替换为真实绝对路径。

| 路由 / 任务 | 子会话唯一读取文件 | 输入（相对 `<WORK_ROOT>/work/<DOC_ID>/`） | 输出（相对 `<WORK_ROOT>/work/<DOC_ID>/`） |
| :--- | :--- | :--- | :--- |
| `ui` 界面截图 | `<SKILL_DIR>/prompts/ui_spec.md` | `ai_images/<Fxxx>.<ext>` | `raw_replies/<Fxxx>.md` |
| `seq` 时序图 | `<SKILL_DIR>/prompts/diagram/diagram_seq.md` | `ai_images/<Fxxx>.<ext>` | `raw_replies/<Fxxx>.md` |
| `fast` 常规图/接口类图 | `<SKILL_DIR>/prompts/diagram/diagram_fast.md` | `ai_images/<Fxxx>.<ext>` | `raw_replies/<Fxxx>.md` |
| `dense` Pass 1 | `<SKILL_DIR>/prompts/diagram/diagram_pass1.md` | `ai_images/<Fxxx>.<ext>` | `analysis/<Fxxx>/pass1_nodes.md` |
| `dense` Pass 2（每批新会话） | `<SKILL_DIR>/prompts/diagram/diagram_pass2.md` | `ai_images/<Fxxx>.<ext>` + `pass1_nodes.md` | `analysis/<Fxxx>/pass2_edges_<批次>.md` |
| `dense` 局部补读（可选） | `<SKILL_DIR>/prompts/diagram/diagram_crop.md` | `ai_images/<Fxxx_crop01.png>` | `analysis/<Fxxx>/patch_crop01.md` |
| `dense` Pass 3（禁读图） | `<SKILL_DIR>/prompts/diagram/diagram_pass3.md` | `pass1_nodes.md` + 全部 `pass2`/`patch` | `raw_replies/<Fxxx>.md` |
| 单篇术语初抽（禁读图） | `<SKILL_DIR>/prompts/extract_glossary.md` | `source.md` | `glossary_draft.yaml` |

## 4. 按需加载参考手册（主控按当前阶段只读对应 1 份）
- 启动**新文档阶段 1**：仅读取 `<SKILL_DIR>/references/stage1_init.md` 执行，结束后输出《阶段 1 体检报告》并**立即暂停**等待人工卡点 1。
- 收到人工确认 `triage.csv` 已填完、启动**阶段 2**：仅读取 `<SKILL_DIR>/references/stage2_convert.md` 执行；每满 10 张强制运行静态门禁 `lint_replies.py`（`TOTAL_ISSUES: 0` 后放行）与 `finalize.py --prune-config`。
- 用户询问人工操作步骤或局部补读命令时：读取 `<SKILL_DIR>/references/human_checkpoints.md` 回复。

## 5. 快速触发示例（StarMind / OpenCode 通用）
- **阶段 1**：`使用 wd2md 技能执行阶段 1：docx="D:\input\Design.docx"，doc_id="Doc4"`（默认输出到当前项目根目录下的 `work/Doc4/`；如需指定其他输出根目录可追加 `work_root="..."`，如 Pandoc 不在 PATH 可追加 `pandoc_bin="D:\Tools\pandoc\pandoc.exe"`）
- **阶段 2**：`使用 wd2md 技能执行阶段 2：doc_id="Doc4"，triage.csv 已填完`
