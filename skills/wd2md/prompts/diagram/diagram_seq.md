# WD2MD UML 时序图专项：单轮直出（diagram_seq.md）

## 0. 硬禁令（违反必触发 413 / 超窗）
1. **禁脚本切图**：严禁调用 Shell/Python 对图片裁剪、放大、缩小或切片。
2. **单图单读**：仅读指定 `work/<文档名>/ai_images/<Fxxx.png>` **1 次**，严禁读取 `assets/`、`crops/` 或其他图片。
3. **类型门禁**：先确认是否为带纵向生命线与横向消息的 UML 时序图；若为架构/类图回复 `TYPE_MISMATCH: diagram`，若为界面截图回复 `TYPE_MISMATCH: ui`，严禁落盘并立即结束。

## 1. 任务与强约束
将时序图转为标准 PlantUML 并写入 `work/<文档名>/raw_replies/<Fxxx>.md`（首行从 `image_id:` 开始，无开场白；写完仅回复“已写入路径：参与者 X、消息 Y、TBD Z”）。
- **头部自解释声明（必须）**：消息交互前按原图从左到右集中声明全部参与者，显示名保留原图完整语义与缩写，交互区用简短 ASCII 别名（如 `participant "任务调度器\n(TS)" as TS`、`actor "操作员\n(OP)" as OP`）；原图仅有缩写则写 `participant "TS" as TS`，严禁臆造全称。
- **去掉下方缩写映射表**：**严禁输出** `### 术语与节点映射表` 或任何下方缩写对照表；仅当图内存在大量局部错误码/位枚举时，才按需追加极简 `### 局部符号说明`（无则省略）。
- **禁止方向指令**：严禁写 `top to bottom direction` 或 `left to right direction`。
- **箭头与分支白名单**：仅用 `->`（同步调用）、`-->`（返回/异步）、`->>`、`-->>`、`->x`（失败中断）；**严禁 Mermaid `-.->`、`-./->`、`==>`**；严格保留 `alt`/`else`/`opt`/`loop`/`par` 并以 `end` 闭合，长参数用 `\n` 换行。
- **注释独占行铁律**：所有单引号 `'` 注释必须独占一行（置于消息正上方或 `@enduml` 前），**严禁追加在声明或消息连线行尾**；模糊处标 `[TBD: 原因]` 并汇总至 `### 不确定项`。

## 2. 落盘精确模板（首行直接从 image_id: 开始）
image_id: <Fxxx>
image_type: diagram
diagram_subtype: seq

```plantuml
@startuml
autonumber
actor "操作员\n(OP)" as OP
participant "任务调度器\n(TS)" as TS
participant "执行模块\n(EX)" as EX

OP -> TS : SubmitJob(job_id)
activate TS
TS -> EX : StartExec(job_id)
activate EX
alt 执行成功
    EX --> TS : Ack(OK)
else 执行超时
    EX --> TS : Err(TIMEOUT)
end
deactivate EX
TS --> OP : ReportStatus()
deactivate TS
@enduml
```

### 不确定项
- 无
