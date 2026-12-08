# WD2MD 图表转换路由索引（image_to_plantuml.md · 项目级 Skill 版）

> **主控/人工分流查表用**；派发零历史子会话时，**只让子会话读取下方对应的 1 个原子 Prompt**（每个严格 ≤50 行、仅含唯一输出模板），严禁将多阶段规范混灌入同一会话。
> `<SKILL_DIR>` 为当前项目内 `wd2md` 技能根目录，`<WORK_ROOT>` 为当前项目工作区根目录。

| `triage.csv` 路由 / 阶段 | 适用场景 | 子会话唯一读取文件 | 输入（相对 `<WORK_ROOT>/work/<DOC_ID>/`） | 输出（相对 `<WORK_ROOT>/work/<DOC_ID>/`） |
| :--- | :--- | :--- | :--- | :--- |
| `fast` | 普通架构/组件/流程/状态图及 ≤15 类的模块接口类图 | `<SKILL_DIR>/prompts/diagram/diagram_fast.md` | `ai_images/<Fxxx.png>` | `raw_replies/<Fxxx>.md` |
| `seq` | UML 时序图（头部 `participant` 自解释，**去掉下方映射表**） | `<SKILL_DIR>/prompts/diagram/diagram_seq.md` | `ai_images/<Fxxx.png>` | `raw_replies/<Fxxx>.md` |
| `dense` · Pass 1 | 高密图/超密类图：抽容器、节点/类/接口、行列与注释 | `<SKILL_DIR>/prompts/diagram/diagram_pass1.md` | `ai_images/<Fxxx.png>` | `analysis/<Fxxx>/pass1_nodes.md` |
| `dense` · Pass 2 | 高密图/超密类图：按层分批抽连线（每批新会话） | `<SKILL_DIR>/prompts/diagram/diagram_pass2.md` | `ai_images/<Fxxx.png>` + `pass1_nodes.md` | `analysis/<Fxxx>/pass2_edges_<批次>.md` |
| `dense` · 局部补读 | 可选：离线 `--crop` 1:1 原像素局部图核对 `[TBD]` | `<SKILL_DIR>/prompts/diagram/diagram_crop.md` | `ai_images/<Fxxx_crop01.png>` | `analysis/<Fxxx>/patch_crop01.md` |
| `dense` · Pass 3 | 高密图/超密类图：纯文本组装交付件（**严禁读图**） | `<SKILL_DIR>/prompts/diagram/diagram_pass3.md` | `pass1_nodes.md` + 全部 `pass2` / `patch` | `raw_replies/<Fxxx>.md` |

## 全局铁律（全部子模板已内置）
1. **统一入口**：所有读图一律走 `<WORK_ROOT>/work/<DOC_ID>/ai_images/`（物理直拷与无损 `IEND` 补尾），严禁回退 `assets/`，严禁脚本切图。
2. **类型门禁**：软件操作界面截图改走 `<SKILL_DIR>/prompts/ui_spec.md`（误派触发 `TYPE_MISMATCH: ui`）；时序图误派给 `fast` 触发 `TYPE_MISMATCH: seq`。
3. **PlantUML 语法红线**：严禁 Mermaid 箭头（`-.->`/`-./->`/`==>`）；**所有单引号 `'` 注释必须独占一行（放在目标连线或声明正上方），严禁与类声明或连线写在同一行**。
4. **发布前置门禁**：落盘后先运行 `py -3.9 "<SKILL_DIR>\scripts\lint_replies.py" --doc-dir "<WORK_ROOT>\work\<DOC_ID>"`（确认 `TOTAL_ISSUES: 0`），再执行 `finalize.py`。
