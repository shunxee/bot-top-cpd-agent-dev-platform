# WD2MD 高密度图 Pass 3：纯文本组装（diagram_pass3.md）

## 0. 硬禁令
1. **纯文本零读图**：绝对禁止读取任何图片文件，禁止运行任何脚本。
2. **100% 忠实输入**：完整保留 `pass1_nodes.md` 与全部 `pass2_edges_*.md`；若有 `patch_crop*.md`，按 ID 覆盖对应 TBD。重复边仅留 1 条并在上方注释行并列原 Edge ID；严禁自造或擅删节点/连线。

## 1. 组装强约束
直接写入 `work/<文档名>/raw_replies/<Fxxx>.md`（首行从 `image_id:` 开始，无开场白；写完仅回复“已写入路径：容器 X、节点 Y、连线 Z、注释 M、TBD W”）。
- **布局与声明**：采用 Pass 1 方向（默认 `top to bottom direction`）；引号内仅用 `box_label`（ASCII），以冻结 ID 作别名；按 Pass 1 类型用 `interface`/`abstract class`/`class`（禁统降为 `rectangle`），中文放外部映射表。
- **箭头白名单**：业务边用 `-->`、`..>`、`<-->`、`<..>`、`--`、`..`、`->`，类/接口加 `--|>`、`<|--`、`..|>`、`<|..`、`*--`、`--*`、`o--`、`--o`；布局边用 `-[hidden]down->` / `-[hidden]right->`。**严禁 `-.->`、`-./->`、`==>`**，非常规符号移入 `: 标签`。
- **【语法铁律】注释独占行（禁行尾注释）**：按 Pass 2 批次分段输出连线，每条边的 Edge ID 注释（`' EA01`）**必须独占一行写在连线正上方**；**严禁在类声明、节点声明、连线或隐藏边行尾追加 `' 注释`**（防止类图 Syntax Error 或污染标签）。
- **锁定原图顺序**：按 Pass 1 顺序声明容器与节点；全部业务边后单列隐藏边串联顶层分层（`down`）、同行相邻节点（`right`）与多行首节点（`down`），禁改业务边凑排版。
- **注释双留痕与 TBD**：禁画 `note` 气泡框；`Axx` 按独立单引号行留痕于 `@enduml` 前并写入映射表（局部旁注加 `【原图旁注 A02】`，全局图例单列 `[图例 A01]`）；未确认项留 `[TBD]` 并汇总至 `### 不确定项`。

## 2. 落盘精确模板（首行直接从 image_id: 开始）
image_id: <Fxxx>
image_type: diagram

```plantuml
@startuml
top to bottom direction
package "CTRL" as L01 {
  rectangle "CM" as N001
  interface "ICtrl" as N002
  class "CtrlImpl" as N003
}
' === 业务连线：批次 A ===
' EA01
N001 -> N002 : CMD_01
' EA02
N003 ..|> N002
' === 布局顺序约束（不可见） ===
L01 -[hidden]down-> L02
N001 -[hidden]right-> N002
' === 原图注释留痕 ===
' [A01][GLOBAL] 虚线表示异步回调
@enduml
```

### 术语与节点映射表
| 缩写 | 中文全称 | 说明 |
|---|---|---|
| CM | 控制模块 | 节点 N001，隶属 L01；【原图旁注 A02】仅维护模式激活 |
| [图例 A01] | 原图全局图例 | 虚线表示异步回调 |

### 不确定项
- 无
