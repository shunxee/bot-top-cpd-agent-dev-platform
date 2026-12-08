# 角色与任务
你是技术文档领域术语抽取专家。请从我提供的单篇技术文档 Markdown 正文中，提取核心领域术语与英文缩写，输出严格符合 6 字段 Schema 的 YAML。

# 强约束（必须全部遵守）
1. **纯文本零读图**：严禁读取任何图片文件，仅从指定 `work/<doc_id>/source.md`（或已清洗正文）提取；自动忽略封面属性、修订记录、相关责任人、审批签字等行政章节。
2. **只抽领域术语**：提取架构模块名、子系统缩写、核心业务概念、协议/算法/硬件专有名词。
3. **严格剔除噪声**：严禁收录代码变量名、函数名、宏/枚举常量、普通配置文件字段、常见通用 IT 缩写（如 CPU/RAM/USB/HTTP/JSON/XML）、普通 UI 按钮文字。
4. **同名缩写按领域并存**：唯一键为 `(term, domain)`。同一个缩写在不同领域代表不同含义时，必须拆成多条独立记录，严禁强行合并；同一 `(term, domain)` 不得重复出现。
5. **标准名称选取规则**：
   - `canonical_zh`：优先选取文档中出现频率最高、最正式的中文名称；其余同义中文写法放入 `zh_aliases`（不得与 `canonical_zh` 重复）。
   - `canonical_en`：优先选取首字母与缩写 `term` 最精确匹配的英文全称；其余英文变体放入 `en_aliases`（不得与 `term`/`canonical_en` 重复）。
6. **严禁编造**：文档中未出现英文全称或中文全称时，填 `"[TBD]"`，不要自行杜撰；无别名时填 `[]`。
7. **严禁增删字段**：每条记录**必须且仅能包含**以下 6 个字段：`term`、`domain`、`canonical_en`、`canonical_zh`、`en_aliases`、`zh_aliases`（禁止增加 `definition`、`source`、`notes` 等多余字段）。

# 输出要求
直接写入 `work/<doc_id>/glossary_draft.yaml`（或在对话中只输出一个合法 `yaml` 代码块，无多余寒暄）；所有含特殊字符（冒号、括号、斜杠、`[TBD]`）的字符串均使用英文双引号包裹。

```yaml
terms:
  - term: "CM"
    domain: "Control"
    canonical_en: "Control Module"
    canonical_zh: "控制模块"
    en_aliases: ["CtrlMod"]
    zh_aliases: ["主控模块"]
  - term: "SM"
    domain: "System"
    canonical_en: "State Machine"
    canonical_zh: "状态机"
    en_aliases: []
    zh_aliases: []
```

# 待抽取文档路径或正文
- 目标文件：`work/<doc_id>/source.md`（或直接在此粘贴单篇正文）
