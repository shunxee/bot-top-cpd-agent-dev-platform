# WD2MD 普通技术图快车道：单轮直出（diagram_fast.md）

## 0. 硬禁令（违反必触发 413 / 超窗）
1. **禁脚本切图**：严禁调用 Shell/Python 对图片裁剪、放大、缩小或切片。
2. **单图单读**：仅读指定 `work/<文档名>/ai_images/<Fxxx.png>` **1 次**，严禁读取 `assets/`、`crops/` 或其他图片。
3. **类型门禁**：若为软件界面截图回复 `TYPE_MISMATCH: ui`；若为 UML 时序图回复 `TYPE_MISMATCH: seq`，均严禁落盘并立即结束。
4. **复杂度止损**：节点/接口球超 25 个、连线超 30 条或类图超 15 类/小字极密时，禁止硬画，直接回复 `NEED_MULTIPASS` 并结束。

## 1. 任务与强约束
将指定图转为标准 PlantUML 与映射表，直接写入 `work/<文档名>/raw_replies/<Fxxx>.md`（首行从 `image_id:` 开始，无开场白；写完仅回复“已写入路径：节点 X、连线 Y、TBD Z”）。
- **框内零中文与类/接口声明**：引号内仅放英文缩写/ASCII（无英文用 `N01` 占位），中文全称放外部映射表；接口/抽象类/类优先用 `interface`、`abstract class`、`class`（禁统降为 `rectangle`）。
- **方向对齐**：默认 `top to bottom direction`（上下分层），仅明显水平流水线用 `left to right direction`。
- **箭头白名单**：架构/流程仅用 `-->`、`..>`、`<-->`、`<..>`、`--`、`..`、`->`；类/接口额外允许 `--|>`、`<|--`、`..|>`、`<|..`、`*--`、`--*`、`o--`、`--o`（成员用 `+`/`-`/`#`）。**严禁 `-.->`、`-./->`、`==>`**；线上 `/` 写入 `: 标签`。
- **注释独占行铁律**：PlantUML 单引号 `'` 注释**必须独占一行**（置于语句正上方），**严禁写在类声明、节点声明或任何连线行尾**（否则触发 Syntax Error 或污染标签）。
- **注释双留痕与 TBD**：禁画 `note` 气泡框；原图图例/旁注按独立单引号行留痕于 `@enduml` 前并同步写入映射表；模糊处标 `[TBD: 原因]` 并汇总至 `### 不确定项`。

## 2. 落盘精确模板（首行直接从 image_id: 开始）
image_id: <Fxxx>
image_type: diagram

```plantuml
@startuml
top to bottom direction
rectangle "CM" as CM
interface "ICtrl" as ICtrl
class "CtrlImpl" as CtrlImpl
CM --> ICtrl : CMD_01
CtrlImpl ..|> ICtrl
' === 原图注释留痕（无则删） ===
' [A01][GLOBAL] 原图图例或全局脚注原文
@enduml
```

### 术语与节点映射表
| 缩写 | 中文全称 | 说明 |
|---|---|---|
| CM | 控制模块 | 节点职责；若有局部旁注追加【原图旁注 A02】原文 |
| ICtrl | 控制接口 | 接口定义 |
| [图例 A01] | 原图全局说明 | 原图底部图例或全局脚注（无则删本行） |

### 不确定项
- 无
