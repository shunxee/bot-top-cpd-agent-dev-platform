# WD2MD 新文档全流程 — 阶段 2：按打标表批量转换与发布（项目级 Skill 版 v1.2）

> **CPD 平台内运行**：平台自动传入路径。阶段 1 完成后，用户在网页看缩略图，可采纳预选、修改任意图片分类，或将任意图片（包括全部图片）交给 Agent。无图时直接继续。分流表是运行内部文件，无需下载、填写或上传。平台用 OpenCode 图片附件启动串行独立会话完成分类和转写，主控会话只读文本。无法识别的图保留原图并在验收报告标出。最终 PDF 和 Markdown 比对仍须确认。下文的手工 CSV、视觉操作和滚动发布适用于脱离 CPD 平台单独运行。平台在全部转写会话结束后统一执行 lint 和 finalize，带 [PENDING] 的转换稿会停在待补图。 若复杂图切片返回 `TYPE_MISMATCH: seq`，平台停止复杂图双轮识别，使用原图切换到时序图流程。

## CPD 平台接受的长时序图 JSON

| 步骤 | 最终回复 | 示例 |
| --- | --- | --- |
| 分段读图 | 返回 `header` 和有序的 `events`。第一段用 `header` 记录参与者及横向位置，后续段可填空字符串。无事件时用 `"events": []`。空白回包保留 `"message": ""`。 | [分段读图示例](../prompts/diagram/sequence_segment_example.json) |
| 最终组装 | `replacement` 是从 `@startuml` 到 `@enduml` 的完整源码字符串。可用 `uncertain` 记录待核对项。 | [最终组装示例](../prompts/diagram/sequence_assembly_example.json) |

平台按附件自身的行范围划定主读区，原图坐标用于运行日志。使用内置 StarMind 时，逐片识别以低推理强度调用。单次 OpenCode 调用的执行上限为 20 分钟。平台保存已完成的可用分段记录。若整段执行超时、缺少最终答复或格式无效，平台将该段沿纵向拆成两个子片，保留重叠边缘供判断边界，再分别识别。子片仍失败时保留「待补图」，下次重试复用已有分段和子片。

每次调用只返回一个 JSON 对象。示例中的值仅用于说明字段结构。分段读图也兼容旧版的 `replacement` 文本，以及可唯一识别的 `messages` 等非空事件数组。只有 `header` 的对象缺少分段结果。需要补充关键信息时，可以返回 `{"question":"请补充可读的循环退出条件。"}`。

## 0. 运行参数（启动先解析环境变量）
- **技能根目录 `$env:WD_SKILL_DIR`**：当前已加载的 `wd2md/SKILL.md` 所在的绝对目录（只读）
- **项目工作区 `$env:WD_WORK_ROOT`**：用户传入的 `work_root`（未传则取当前打开的项目根目录）
- **目标工作目录 `$DOC`**：`$env:WD_WORK_ROOT\work\$env:WD_DOC`
- **人工打标表**：`$DOC\triage.csv`
- **非功能章节裁剪配置**：`$env:WD_SKILL_DIR\config\prune_sections.yaml`（可通过 `--no-prune` 关闭，或由用户传入项目自定义 `--prune-config` 覆盖）
- **滚动发布批次**：每 **10 张** 跑一次静态语法硬门禁（`lint_replies.py`）+ `finalize.py`

> CPD 平台的细长时序图走分段通道。平台从原图按全宽原始像素切片，相邻片段重叠，每个视觉会话只处理一个片段。最后用纯文本汇总消息顺序和跨片段分支，未辨认出的条件保留为 `[TBD]` 或交给用户补充。手工运行仍以原子提示中的读图约束为准。

## 1. 编排红线
1. **主控会话严禁读图**；每张图必须**严格串行**交由独立、零历史上下文会话处理（每次并发 = 1）。若当前宿主不支持自动拉起零历史子会话，完成步骤 1 后立即暂停，按批输出单图复制即发短指令（含真实绝对路径）交人工在新空白会话中逐张执行。
2. **所有视觉规范以 `<SKILL_DIR>/prompts/` 原子 Prompt 为唯一真相源**：每次读图**只引用对应的 1 份 ≤50 行原子文件**（见步骤 2 路由表），严禁整包灌入或自行改写内部规则，杜绝多阶段模板串台。
3. **断点续跑保护**：已存在且通过 `lint_replies.py` 语法门禁的 `$DOC/raw_replies/<Fxxx>.md` 自动跳过，不覆盖。

## 2. 执行步骤（严格串行）
1. **校验打标表与同步 `skip`**：
   - 用 Python 3.9 校验 `$DOC/triage.csv` 所有待处理行 `route` 均为 `fast|seq|dense|ui|skip`；若存在空值、`skip?` 或非法值，列出 `image_id` 并立即暂停。
   - 将 `route == "skip"` 对应行同步更新至 `$DOC/image_manifest.csv` 的 `status=skip`（严守 12 列契约，不改动其他字段）。
   - 按 `ui` → `seq` → `fast` → `dense` 顺序排队（过滤已有合规产物）。

2. **按路由串行派发零历史会话（每 10 张为 1 批）**：
   - **`ui`**：仅读取 `<SKILL_DIR>/prompts/ui_spec.md`，处理 `$DOC/ai_images/<Fxxx>.<ext>`，落盘 `$DOC/raw_replies/<Fxxx>.md`。
   - **`seq`**：仅读取 `<SKILL_DIR>/prompts/diagram/diagram_seq.md`（头部 `participant` 自解释，**去掉下方缩写映射表**），处理 `$DOC/ai_images/<Fxxx>.<ext>`，落盘 `$DOC/raw_replies/<Fxxx>.md`。
   - **`fast`**：仅读取 `<SKILL_DIR>/prompts/diagram/diagram_fast.md`（普通架构/流程/模块接口类图），处理 `$DOC/ai_images/<Fxxx>.<ext>`，落盘 `$DOC/raw_replies/<Fxxx>.md`。
   - **`dense`（及 `fast` 返回 `NEED_MULTIPASS` 自动升级的图）**：按 3 个独立零历史会话串行执行：
     1. 读取 `<SKILL_DIR>/prompts/diagram/diagram_pass1.md` → 输出 `$DOC/analysis/<Fxxx>/pass1_nodes.md`；
     2. 主控纯文本读 `pass1_nodes.md` 划分 2～4 个连线批次，**每批独立会话**读取 `<SKILL_DIR>/prompts/diagram/diagram_pass2.md` → 输出 `pass2_edges_<批号>.md`；
     3. 纯文本会话（**严禁读图**）读取 `<SKILL_DIR>/prompts/diagram/diagram_pass3.md` → 组装落盘 `$DOC/raw_replies/<Fxxx>.md`。
   - **拒答处理**：遇到 `TYPE_MISMATCH` 不重试、不中断整批，记录到异常清单待汇报。

3. **批次静态语法硬门禁（每满 10 张及全篇结束必跑）**：
   - 设置 `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8` 与 `$env:PYTHONUTF8 = "1"` 后执行：
     ```powershell
     py -3.9 "$env:WD_SKILL_DIR\scripts\lint_replies.py" --doc-dir "$env:WD_WORK_ROOT\work\$env:WD_DOC"
     ```
   - 门禁自动校验：顶部 `image_id`/`image_type`/`diagram_subtype`、`ui` 含 `### 界面结构规约` 紧接表格、`@startuml/@enduml` 成对闭合、0 非法/Mermaid 箭头、**0 行尾单引号注释（防止类图/连线同行注释报错）**、非时序图框内 0 中文、`seq` 不含 `direction` 且无多余下方映射表。
   - 若仅命中确定性非法箭头（如 `-.->`、`==>`）或行尾注释（如 `N003 ..|> N002 ' EA02`），由主控纯文本定点修复（将行尾注释拆至上一行独立注释行）后复扫直至 `TOTAL_ISSUES: 0`；结构/语义问题留待人工处理。

4. **滚动发布与终验报告**：
   - 每批语法门禁清零后执行：
     ```powershell
     py -3.9 "$env:WD_SKILL_DIR\scripts\finalize.py" --doc-dir "$env:WD_WORK_ROOT\work\$env:WD_DOC" --output-dir "$env:WD_WORK_ROOT\output" --prune-config "$env:WD_SKILL_DIR\config\prune_sections.yaml" --force
     ```
   - 全部批次结束后读取 `$env:WD_WORK_ROOT\output\<DOC_ID>\review_report.md`，输出 **《新文档交付验收报告》**：总覆盖率（按路由分类）、`skip` 数、`## 已裁剪非功能章节清单` 复核摘要、`[PENDING]`/`TYPE_MISMATCH` 异常清单、按图号汇总的 `[TBD]` 列表（标出建议 `--crop` 补读的高密图）及最终成品路径，提示人工进入**卡点 2（按需）/ 卡点 3（必做）**。
