---
name: sdfs2-to-markdown
description: Convert user-provided SDFS2 software design documentation to traceable Markdown for CPD development.
---

# SDFS2 软件设计文档转 Markdown

1. 从工作区指令中的 docs 路径定位用户指定的源文档，确认版本。已有纯文本和 Markdown 可直接读取。DOCX 可用 Python 标准库读取 ZIP 内的 XML，PDF 可在系统已有 pdftotext 时提取；如为扫描件或无法读取，报告缺失内容并请用户提供可读来源。
2. 将设计目标、组件、接口、消息字段、状态与异常处理、部署依赖和验证项按源文档组织。保留原始名称、单位和需求编号。对照源文件的页码或章节；没有来源的内容标记为待确认。
3. 将转换结果写入 docs 目录下独立 Markdown 文件，保留原文件。告诉用户输出路径和有待人工确认的部分。

## 平台工作流目录

使用工作流任务传入的绝对路径。原始 Word 在 `source_docx`，预提取的正文和原始图位于 `word_input`。只读取原始材料。将最终 Markdown 写为 `output/requirements.md`，可交付的 PlantUML 源码和成品图也放在 `output` 顶层。需要澄清时写入 `output/questions.json`，按任务给出的格式记录问题与选项。提取文件、缓存和临时脚本输出放在 `intermediate`，最终 Markdown 不应链接到这个可清理目录。

平台负责准备供人工比对的原文 PDF。确认后的 Markdown 副本及用户备注会用于 CPD 自动开发。
