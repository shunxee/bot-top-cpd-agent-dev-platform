from __future__ import annotations

# WD2MD A3：从只读工作区组装单篇文档。

import argparse
import bisect
import csv
import os
import posixpath
import re
import shutil
import sys
import time
from contextlib import contextmanager
from dataclasses import dataclass, field
from html import unescape
from pathlib import Path, PurePosixPath
from typing import Dict, Iterator, List, Optional, Set, Tuple
from urllib.parse import quote, unquote


COLUMNS = (
    "image_id", "original_name", "asset_path", "source_type", "anchor_status",
    "image_type", "status", "orig_width", "orig_height", "orig_size_kb",
    "ai_inputs", "notes",
)
OUTPUT_NAMES = ("assets", "diagrams", "glossary.yaml", "document.md", "review_report.md")
WORK_NAME = ".wd2md-finalize"
TERM_FIELDS = ("term", "domain", "canonical_en", "canonical_zh", "en_aliases", "zh_aliases")
ANCHOR = re.compile(r"<!--\s*WD2MD:FIG:([^<>\s]+)\s*-->")
FENCE = re.compile(r" {0,3}(`{3,}|~{3,})(.*)")
LIST_ITEM = re.compile(r"^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+")
HEADING = re.compile(r" {0,3}(#{1,6})[ \t]+(.+?)\s*#*\s*$")
META = re.compile(r'''\s*(?:[-*][ \t]+)?(?:\*\*)?(image_type|image_id|diagram_subtype)(?:\*\*)?\s*[:：](?:\*\*)?'''
                  r'''\s*(?:\*\*)?[`'"]?([\w-]+)[`'"]?(?:\*\*)?\s*(?:#.*)?$''', re.I)
TBD = re.compile(r"\[TBD[^\]\n]*\]", re.I)
NODE = re.compile(r'^\s*(rectangle|component|participant|node|actor|database|interface|class|'
                  r'abstract\s+class|enum|object|state|package|boundary|control|entity|queue)'
                  r'\s+"((?:\\.|[^"\\])*)"', re.I)
HAN = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\U00020000-\U0002FA1F]")
Row = Dict[str, str]


def write_text(path: Path, value: str) -> None:
    with path.open("w", encoding="utf-8", newline="\n") as stream:
        stream.write(value)


def read_manifest(path: Path) -> List[Row]:
    with path.open(encoding="utf-8", newline="") as stream:
        if stream.read(1) != "\ufeff":
            stream.seek(0)
        reader = csv.DictReader(stream, strict=True)
        if reader.fieldnames != list(COLUMNS):
            raise ValueError("image_manifest.csv 需要 A1/A2 的 12 列固定表头：" + ",".join(COLUMNS))
        seen: Set[str] = set()
        rows = []
        for row in reader:
            if None in row or None in row.values():
                raise ValueError("CSV 第 %d 行列数不符" % reader.line_num)
            fid = row["image_id"]
            if not re.fullmatch(r"F[0-9]{3,}", fid) or fid in seen:
                raise ValueError("CSV 第 %d 行图号无效或重复：%s" % (reader.line_num, fid))
            seen.add(fid)
            rows.append(row)
        return rows


@dataclass
class Fence:
    start: int
    marker: str
    language: str
    close: Optional[int] = None


# 保留字符偏移与行号，让报告和回填都对应原文。代码示例中的链接、标题和锚点没有指令语义。
LITERAL = re.compile(r"<!--.*?(?:-->|\Z)|(?<![\\`])(?P<ticks>`+)(?!`)"
                     r"(?:(?!\n[ \t]*\n).)*?(?<!`)(?P=ticks)(?!`)", re.S)


def mask_literal(match: re.Match) -> str:
    value = match.group()
    if ANCHOR.fullmatch(value):
        return value
    return re.sub(r"[^\n]", " ", value)


class Markdown:
    def __init__(self, text: str):
        self.lines = text.split("\n")
        self.fences: List[Fence] = []
        active = None
        shown = []
        comment = False
        indent = 0
        indented_code = False
        for i, line in enumerate(self.lines):
            body = re.sub(r"^(?: {0,3}>[ \t]?)+", "", line).expandtabs(4)
            if indent and body.startswith(" " * indent):
                body = body[indent:]
            elif body.strip():
                indent = 0
            item = None if active else LIST_ITEM.match(body)
            if item:
                indent += item.end()
                body = body[item.end():]
            marker = FENCE.fullmatch(body)
            if active:
                shown.append(" " * len(line))
                if marker and marker[1].startswith(active.marker) and not marker[2].strip():
                    active.close = i
                    active = None
            elif marker and not comment and not (marker[1][0] == "`" and "`" in marker[2]):
                info = marker[2].strip().split()
                active = Fence(i, marker[1], info[0].lower() if info else "")
                self.fences.append(active)
                shown.append(" " * len(line))
            elif body.startswith("    ") and (indented_code or i == 0 or not self.lines[i - 1].strip()):
                shown.append(" " * len(line))
                indented_code = True
            else:
                shown.append(line)
                if body.strip():
                    indented_code = False
                if "<!--" in line or "-->" in line:
                    # 行内代码中的 HTML 示例不影响后续围栏的识别。
                    ordinary = re.sub(r"(`+)(?!`).*?(?<!`)\1(?!`)", "", line)
                    if "<!--" in ordinary or "-->" in ordinary:
                        comment = ordinary.rfind("<!--") > ordinary.rfind("-->")
        self.visible = LITERAL.sub(mask_literal, "\n".join(shown)).split("\n")


@dataclass
class Reply:
    image_id: str = ""
    kind: str = ""
    diagram_subtype: str = ""
    code: Optional[str] = None
    fence: str = "```"
    mapping: str = ""
    ui: str = ""
    doubts: List[str] = field(default_factory=list)


def uncertainty_items(lines: List[str]) -> List[str]:
    items: List[str] = []
    bullet = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?")
    for line in lines:
        value = bullet.sub("", line).strip()
        if not value or re.fullmatch(r"(?:无|none|n/a)[。.!！]?", value.strip("*` "), re.I):
            continue
        if items and line[:1].isspace() and not bullet.match(line):
            items[-1] += " " + value
        else:
            items.append(value)
    return items


def has_table(lines: List[str]) -> bool:
    for i, line in enumerate(lines[1:], 1):
        cells = line.strip().strip("|").split("|")
        if "|" in lines[i - 1] and "|" in line and all(re.fullmatch(r"\s*:?-+:?\s*", c) for c in cells):
            return True
    return False


def reply_field(title: str) -> str:
    if title in ("不确定项", "界面结构规约"):
        return title
    return "映射和说明" if "映射" in title or "说明" in title else ""


def parse_reply(raw: str) -> Reply:
    text = raw.lstrip("\ufeff").strip()
    lines = text.split("\n")
    wrapper = FENCE.fullmatch(lines[0])
    last = FENCE.fullmatch(lines[-1])
    if (wrapper and wrapper[2].strip().lower() in ("md", "markdown", "") and len(lines) > 1
            and last and last[1].startswith(wrapper[1]) and not last[2].strip()):
        text = "\n".join(lines[1:-1])
    md = Markdown(text)
    result = Reply()
    first = next((f for f in md.fences if f.language == "plantuml"), None)
    if first and first.close is not None:
        result.code = "\n".join(md.lines[first.start + 1:first.close]) + "\n"
        # 回复可以使用波浪线或更长的围栏；交付统一用不会被源码意外闭合的反引号围栏。
        runs = re.findall(r"^ {0,3}(`{3,})[ \t]*$", result.code, re.M)
        result.fence = "`" * max(3, 1 + max(map(len, runs), default=0))

    # 每个二/三级字段独立抽取，遇到同级、上级或新的约定字段时结束。
    headings = []
    for i, line in enumerate(md.visible):
        meta = META.fullmatch(md.lines[i]) if line.strip() else None
        if meta:
            if meta[1].lower() == "image_id":
                result.image_id = result.image_id or meta[2].upper()
            elif meta[1].lower() == "diagram_subtype":
                result.diagram_subtype = result.diagram_subtype or meta[2].lower()
            else:
                result.kind = result.kind or meta[2].lower()
        heading = HEADING.fullmatch(line)
        if heading:
            title = heading[2].rstrip("：: ").strip()
            headings.append((i, len(heading[1]), title))

    mapping = []
    uncertain = []
    has_ui = False
    uml_lines = {k for f in md.fences if f.language == "plantuml"
                 for k in range(f.start, f.close + 1 if f.close is not None else len(md.lines))}
    section_lines: Set[int] = set()
    for j, (i, level, title) in enumerate(headings):
        name = reply_field(title)
        if level not in (2, 3) or not name:
            continue
        end = next((k for k, depth, heading in headings[j + 1:]
                    if depth <= level or (depth <= 3 and reply_field(heading))), len(md.lines))
        section_lines.update(range(i, end))
        body = [md.lines[k] for k in range(i + 1, end) if k not in uml_lines]
        if name == "不确定项":
            uncertain.extend(uncertainty_items(body))
        elif name == "界面结构规约":
            has_ui = True
            if not result.ui and has_table(md.visible[i + 1:end]):
                result.ui = "### 界面结构规约\n\n" + "\n".join(body).strip()
        else:
            mapping.append("\n".join([md.lines[i]] + body).strip())

    # 首个源码块后也接受无标题的说明段落或表格；操作提示、后续候选源码不进入正文。
    if first and first.close is not None:
        start = first.close + 1
        boundaries = [i for i, _, _ in headings if i >= start]
        boundaries.extend(f.start for f in md.fences if f.start >= start)
        plain = [md.lines[k] for k in range(start, min(boundaries, default=len(md.lines)))
                 if k not in section_lines and not META.fullmatch(md.lines[k])]
        if any(line.strip() for line in plain):
            mapping.insert(0, "\n".join(plain).strip())
    result.mapping = "\n\n".join(mapping)
    result.kind = result.kind or ("diagram" if first else "ui" if has_ui else "other")
    unique = list(dict.fromkeys(uncertain))
    mentioned = {mark for item in unique for mark in TBD.findall(item)}
    result.doubts = unique + [mark for mark in dict.fromkeys(TBD.findall(raw)) if mark not in mentioned]
    return result


def chinese_node(match: re.Match, subtype: str) -> bool:
    if subtype == "seq" and match[1].lower() in ("actor", "participant"):
        return False
    return bool(HAN.search(match[2]))


def uml_warnings(code: str, diagram_subtype: str = "") -> List[str]:
    warnings = []
    for directive in ("@startuml", "@enduml"):
        if not re.search(r"^[ \t]*" + directive + r"\b", code, re.I | re.M):
            warnings.append("缺少 PlantUML 指令 `" + directive + "`")
    for number, line in enumerate(code.splitlines(), 1):
        match = NODE.match(line)
        if match and chinese_node(match, diagram_subtype):
            warnings.append("box_contains_chinese_warning · 源码第 %d 行，框内“%s”含中文，请核对英文缩写。"
                            % (number, match[2]))
    return warnings


@dataclass(frozen=True)
class Link:
    start: int
    end: int
    target: str
    image: bool
    definition_start: Optional[int] = None


TOKEN = re.compile(r'''\\[\\!\[\]]|!\[|\[|\]|\n[ \t]*\n|<(?:img|a)(?=[\s/>])(?:[^'"<>]|"[^"]*"|'[^']*')*>''', re.I)
ATTRIBUTE = re.compile(r'''\s(src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))''', re.I)
DEFINITION = re.compile(r"^ {0,3}\[([^\[\]\n]+)\]:[ \t]*(?:\n[ \t]*)?", re.M)
REF_LABEL = re.compile(r"\[((?:\\.|[^\[\]\\\n])*)\]")
LINK_END = re.compile(r'''(?:\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?\s*\)''')


def destination(text: str, start: int) -> Optional[Tuple[str, int]]:
    """解析 Markdown 目标，兼容尖括号路径及带括号的文件名。"""
    if text.startswith("<", start):
        angle = re.match(r"<((?:\\.|[^\\<>\n])*)>", text[start:])
        return (angle[1], start + angle.end()) if angle else None
    i, depth = start, 0
    while i < len(text):
        char = text[i]
        if char.isspace() or (char == ")" and not depth):
            break
        if char == "\\" and i + 1 < len(text):
            i += 2
            continue
        if char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
        i += 1
    return (text[start:i], i) if depth == 0 else None


def label_key(label: str) -> str:
    return " ".join(label.casefold().split())


def markdown_links(md: Markdown) -> List[Link]:
    text = "\n".join(md.visible)
    definitions: Dict[str, Tuple[str, int]] = {}
    def_ends = {}
    for match in DEFINITION.finditer(text):
        found = destination(text, match.end())
        if found and found[0]:
            definitions.setdefault(label_key(match[1]), (found[0], match.start()))
            def_ends[match.start(1) - 1] = text.find("\n", found[1])
    links = []
    stack: List[Tuple[int, bool]] = []
    pos = 0
    while True:
        token = TOKEN.search(text, pos)
        if not token:
            return links
        value, pos = token[0], token.end()
        if token.start() in def_ends:
            end = def_ends[token.start()]
            pos = len(text) if end < 0 else end
        elif value.startswith("\n"):
            stack.clear()
        elif value in ("![", "["):
            stack.append((token.start(), value == "!["))
        elif value.startswith("<"):
            image = value[:4].lower() == "<img"
            for attr in ATTRIBUTE.finditer(value):
                if attr[1].lower() == ("src" if image else "href"):
                    links.append(Link(token.start(), pos, next(v for v in attr.groups()[1:] if v is not None), image))
                    break
        elif value == "]" and stack:
            start, image = stack.pop()
            if text.startswith("(", pos):
                at = pos + 1
                while at < len(text) and text[at].isspace():
                    at += 1
                found = destination(text, at)
                closing = LINK_END.match(text, found[1]) if found else None
                if found and closing:
                    pos = closing.end()
                    links.append(Link(start, pos, found[0], image))
            else:
                explicit = REF_LABEL.match(text, pos)
                label = text[start + (2 if image else 1):token.start()]
                key = label_key(explicit[1] if explicit and explicit[1] else label)
                if key in definitions:
                    pos = explicit.end() if explicit else pos
                    target, definition = definitions[key]
                    links.append(Link(start, pos, target, image, definition))


def local_path(raw: str, normalize: bool = True) -> Optional[str]:
    value = unescape(raw)
    if not value or value.startswith(("#", "?", "/", "\\")) or re.match(r"^[a-z][a-z0-9+.-]*:", value, re.I):
        return None
    name = unquote(re.split(r"[?#]", value, maxsplit=1)[0])
    name = re.sub(r"\\([()\[\]<> ])", r"\1", name).replace("\\", "/")
    return posixpath.normpath(name) if normalize else name


def line_offsets(lines: List[str]) -> List[int]:
    offsets = [0]
    for line in lines[:-1]:
        offsets.append(offsets[-1] + len(line) + 1)
    return offsets


@dataclass
class Figure:
    fid: str
    status: str
    asset: str
    original: str
    completed_as: str = ""
    insert: str = ""
    replace_image: bool = False
    ensure_display: bool = False
    blockers: List[str] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)
    doubts: List[str] = field(default_factory=list)

    @property
    def url(self) -> str:
        return "./" + quote(self.asset, safe="/")

    def pending(self, reason: str) -> None:
        self.blockers.append(reason)
        self.insert = "> [PENDING: %s 尚未完成 AI 转换，当前状态：%s]" % (self.fid, self.status)


def asset_name(row: Row) -> str:
    value = row["asset_path"].replace("\\", "/")
    if not value:
        return ""  # A1 的 missing_source_image 没有可猜测的文件扩展名。
    path = PurePosixPath(value)
    if (len(path.parts) != 2 or path.parts[0] != "assets" or path.stem != row["image_id"]
            or not path.suffix or re.search(r'[:<>"|?*\x00-\x1f]', path.name)):
        raise ValueError("%s 的 asset_path 不符合 assets/%s.<ext>：%s" % (row["image_id"], row["image_id"], value))
    return path.as_posix()


def prepare_figure(doc: Path, stage: Path, row: Row) -> Figure:
    fig = Figure(row["image_id"], row["status"], asset_name(row), row["original_name"])
    path = doc / "raw_replies" / (fig.fid + ".md")
    reply = parse_reply(path.read_text(encoding="utf-8")) if path.is_file() else None
    if reply:
        fig.doubts = reply.doubts
    if fig.status == "skip":
        return fig

    asset = doc / fig.asset
    if fig.asset and asset.is_file() and asset.resolve().is_relative_to(doc / "assets"):
        shutil.copyfile(asset, stage / fig.asset)
        fig.ensure_display = True
    else:
        fig.blockers.append("原图缺失或超出 assets 目录：" + (fig.asset or fig.original or "清单路径为空"))

    if row["image_type"] == "already_spec" or (fig.status == "done" and reply is None):
        kind = row["image_type"]
        fig.completed_as = kind if kind in ("diagram", "ui") else "already_spec"
        fig.ensure_display = False  # 仅移除锚点，逐段保留 A1 已有规约。
    elif reply is None:
        if fig.status != "skip_candidate":
            fig.pending("缺少 raw_replies/%s.md" % fig.fid)
    elif reply.image_id and reply.image_id != fig.fid:
        fig.pending("回复的 image_id 为 %s，与锚点图号不一致" % reply.image_id)
    elif reply.kind == "diagram" and reply.code and reply.code.strip():
        filename = fig.fid + ".puml"
        write_text(stage / "diagrams" / filename, reply.code)
        fig.warnings = uml_warnings(reply.code, reply.diagram_subtype)
        links = "[PlantUML 源码](./diagrams/%s)" % filename
        if fig.asset:
            links = "[原始图表 %s](%s) | %s" % (fig.fid, fig.url, links)
        fig.insert = links + "\n\n" + reply.fence + "plantuml\n" + reply.code + reply.fence
        if reply.mapping:
            fig.insert += "\n\n" + reply.mapping
        fig.completed_as, fig.replace_image, fig.ensure_display = "diagram", True, False
    elif reply.kind == "ui" and reply.ui:
        fig.completed_as, fig.insert = "ui", "<!-- wd2md-ui: %s -->\n\n%s" % (fig.fid, reply.ui)
    else:
        reasons = {"diagram": "缺少完整、非空的 plantuml 围栏代码块", "ui": "缺少界面结构规约标题或 Markdown 表格",
                   "other": "回复类型为 other，保留原图，待人工确认"}
        fig.pending(reasons.get(reply.kind, "无法识别回复的 image_type：" + reply.kind))
    return fig


def figure_anchor(md: Markdown, index: int) -> Optional[str]:
    line = md.visible[index].strip()
    match = ANCHOR.fullmatch(line)
    if match and line == md.lines[index].strip():
        return match[1]
    return None


@dataclass
class PruneRules:
    remove: List[re.Pattern]
    keep: List[re.Pattern]
    protect_figures: bool
    keywords: List[str]
    min_hits: int


def load_prune_rules(path: Path, doc_id: str) -> Optional[PruneRules]:
    try:
        import yaml
    except ImportError as exc:
        raise ValueError("--prune-config 需要 PyYAML") from exc
    try:
        cfg = yaml.safe_load(path.read_text(encoding="utf-8-sig"))
    except yaml.YAMLError as exc:
        raise ValueError("裁剪配置 YAML 错误：" + str(exc)) from exc

    def mapping(value, key):
        if not isinstance(value, dict):
            raise ValueError(key + " 必须是映射")
        return value

    def strings(value, key):
        if not isinstance(value, list) or any(not isinstance(v, str) or not v.strip() for v in value):
            raise ValueError(key + " 必须是非空字符串组成的列表")
        return value

    def flag(value, key):
        if not isinstance(value, bool):
            raise ValueError(key + " 必须是布尔值")
        return value

    cfg = mapping(cfg, "裁剪配置")
    overrides = mapping(cfg.get("per_doc_overrides", {}), "per_doc_overrides")
    override = mapping(overrides.get(doc_id, {}), doc_id)
    merged = {**cfg, **override}
    if not flag(merged.get("enabled", True), "enabled"):
        return None
    table_key = "remove_leading_metadata_tables"
    table = {**mapping(cfg.get(table_key, {}), table_key),
             **mapping(override.get(table_key, {}), table_key)}
    keywords = strings(table.get("header_keywords", []), "header_keywords")
    if not flag(table.get("enabled", True), table_key + ".enabled"):
        keywords = []
    minimum = table.get("min_keyword_hits", 2)
    if type(minimum) is not int or minimum < 1:
        raise ValueError("min_keyword_hits 必须是正整数")

    def patterns(key, extra):
        items = strings(merged.get(key, []), key) + strings(override.get(extra, []), extra)
        try:
            return [re.compile(item) for item in items]
        except re.error as exc:
            raise ValueError(key + " 的正则表达式错误：" + str(exc)) from exc

    return PruneRules(patterns("remove_heading_patterns", "extra_remove_headings"),
                      patterns("force_keep_patterns", "extra_force_keep"),
                      flag(merged.get("keep_if_contains_active_figure", True), "keep_if_contains_active_figure"),
                      keywords, minimum)


NUMBER_PREFIX = re.compile(r"^(?:第\s*[零〇一二三四五六七八九十百千万两\d]+\s*[章节篇部]\s*[:：、.．-]?\s*|"
                           r"\d+(?:[.．]\d+)*(?:[.．、)）]\s*|\s+))")
SETEXT = re.compile(r" {0,3}(=+|-+)[ \t]*$")
TABLE_ROW = re.compile(r" {0,3}\|.*\|[ \t]*$")
TABLE_DIVIDER = re.compile(r"^\s*\|[\s:\-|]+\|\s*$")


def prune_source(source: str, rules: PruneRules, figures: Dict[str, Figure], doc_id: str
                 ) -> Tuple[str, List[str], Dict[str, int]]:
    md = Markdown(source)
    lines = md.visible
    headings = {}
    for i, line in enumerate(lines):
        match = HEADING.fullmatch(line)
        if match:
            headings[i] = (len(match[1]), md.lines[i].strip().strip("#").strip())
        elif i and SETEXT.fullmatch(line) and lines[i - 1].strip() and i - 1 not in headings:
            prev = lines[i - 1]
            if not prev.lstrip().startswith(("|", ">", "<", "- ", "* ")) and not SETEXT.fullmatch(prev):
                headings[i - 1] = (1 if "=" in line else 2, md.lines[i - 1].strip())

    def normalized(title):
        return NUMBER_PREFIX.sub("", title).strip()

    def matching(patterns, value):
        return next((rx.pattern for rx in patterns if rx.search(value)), "")

    # 预计算各标题的实际边界，子标题的强保留也保护其所属的待删章节。
    ends = {}
    parents = []
    inherited = {}
    for i, (depth, title) in headings.items():
        while parents and headings[parents[-1]][0] >= depth:
            ends[parents.pop()] = i
        inherited[i] = inherited[parents[-1]] if parents else ""
        inherited[i] = inherited[i] or matching(rules.keep, title) or matching(rules.keep, normalized(title))
        parents.append(i)
    ends.update(dict.fromkeys(parents, len(lines)))

    audit: List[str] = []
    counts: Dict[str, int] = {}
    kept = []
    # 保留仍由其他位置引用的链接定义或显式/自动章节目标。
    offsets = line_offsets(md.lines)
    targets = []
    reference_uses = []
    for link in markdown_links(md):
        line = bisect.bisect_right(offsets, link.start) - 1
        if "#" in link.target:
            targets.append((line, unquote(link.target)))
        if link.definition_start is not None:
            definition = bisect.bisect_right(offsets, link.definition_start) - 1
            reference_uses.append((line, definition))

    def consider(start, end, label, rule):
        reasons = []
        protected = inherited.get(start, "")
        anchors = []
        fragments = set()
        for n in range(start, end):
            fid = figure_anchor(md, n)
            if fid:
                anchors.append(fid)
            value = lines[n].strip()
            protected = protected or matching(rules.keep, value)
            if n in headings:
                title = headings[n][1]
                protected = protected or inherited[n]
                slug = re.sub(r"[^\w\s-]", "", title.lower()).replace(" ", "-")
                fragments.update((title, slug))
            fragments.update(re.findall(r'(?:\{#|\b(?:id|name)=["\'])([\w.-]+)', value))
        if protected:
            reasons.append("强保留 " + protected)
        active = [fid for fid in dict.fromkeys(anchors) if fid not in figures or figures[fid].status != "skip"]
        if rules.protect_figures and active:
            reasons.append("有效或待核对的图片锚点 " + "、".join(active))
        for n, target in targets:
            name, fragment = target.split("#", 1)
            if (not start <= n < end and name in ("", "document.md", "./document.md")
                    and fragment in fragments):
                reasons.append("文内链接 " + target)
        for line, definition in reference_uses:
            if start <= definition < end and not start <= line < end:
                reasons.append("第 %d 行引用此处的链接定义" % (line + 1))
        where = "%s（source.md 第 %d–%d 行，规则 %s）" % (label, start + 1, end, rule)
        if reasons:
            audit.append("护栏拦截，保留 " + where + " · " + "；".join(dict.fromkeys(reasons)))
            kept.extend(md.lines[start:end])
        else:
            audit.append("已裁剪 " + where)
            for n in range(start + 1, end):
                if n in headings:
                    audit.append("随父章节裁剪 " + headings[n][1] + "（source.md 第 %d 行）" % (n + 1))
            for fid in anchors:
                if fid in figures:
                    counts[fid] = counts.get(fid, 0) + 1

    # 允许文档总标题后的封面表；进入首个业务章节后，表格不再参加关键词裁剪。
    heading_ids = list(headings)
    i = 0
    leading = True
    while i < len(lines):
        if i in headings:
            depth, title = headings[i]
            pattern = matching(rules.remove, normalized(title))
            if pattern:
                end = ends[i]
                consider(i, end, title, pattern)
                i = end
                continue
            title_only = (i == heading_ids[0] and depth == 1 and not inherited[i]
                          and title == normalized(title)
                          and (title.casefold() == doc_id.casefold() or
                               (len(heading_ids) > 1 and headings[heading_ids[1]][0] > 1)))
            if not title_only:
                leading = False
        if (leading and rules.keywords and TABLE_ROW.fullmatch(lines[i])
                and i + 1 < len(lines) and TABLE_DIVIDER.fullmatch(lines[i + 1])
                and has_table(lines[i:i + 2])):
            end = i + 2
            while end < len(lines) and TABLE_ROW.fullmatch(lines[end]):
                end += 1
            def cells(row):
                return [cell.strip() for cell in re.split(r"(?<!\\)\|", row.strip()[1:-1])]
            candidates = cells(md.lines[i]) + [cells(row)[0] for row in md.lines[i + 2:end]]
            hits = {word for word in rules.keywords if any(word in cell for cell in candidates)}
            # “相关责任人”与其子串“责任人”只计一次，除非另有单独单元格命中。
            hits = {word for word in hits if any(word in cell and not any(
                word != longer and word in longer and longer in cell for longer in hits) for cell in candidates)}
            if len(hits) >= rules.min_hits:
                consider(i, end, "顶部元数据表", "、".join(sorted(hits)))
                i = end
                continue
        kept.append(md.lines[i])
        i += 1
    return "\n".join(kept), audit, counts


def assemble(source: str, figures: Dict[str, Figure],
             pruned_counts: Optional[Dict[str, int]] = None) -> Tuple[str, List[str]]:
    md = Markdown(source)
    offsets = line_offsets(md.lines)
    edits: List[Tuple[int, int, str]] = []
    shown: Set[str] = set()
    single_images: Dict[Tuple[int, str], int] = {}
    by_path = {(f.asset or local_path(f.original)): f for f in figures.values() if f.asset or f.original}
    links = markdown_links(md)
    outer_links = {link.start: link.end for link in links if not link.image}
    for link in links:
        target = local_path(link.target)
        fig = by_path.get(target) if target and link.image else None
        if fig is None:
            continue
        shown.add(fig.fid)
        start, end = link.start, link.end
        # A1 也会保留仅包裹图片的超链接和跨行 HTML img 标签。
        if start - 1 in outer_links and source[end:end + 1] == "]":
            start, end = start - 1, outer_links[start - 1]
        if fig.status == "skip":
            # A1 为同一母图只留一个锚点；表格单元和复用位置也要去掉该图的展示。
            edits.append((start, end, "<!-- skipped: %s -->" % fig.fid))
        first_line = bisect.bisect_right(offsets, start) - 1
        last_line = bisect.bisect_right(offsets, end - 1) - 1
        tail = source[end:offsets[last_line] + len(md.lines[last_line])]
        if not source[offsets[first_line]:start].strip() and re.fullmatch(r"\s*(?:\{[^{}\n]*\})?\s*", tail):
            single_images[last_line, fig.fid] = offsets[first_line]

    counts: Dict[str, int] = dict.fromkeys(figures, 0)
    counts.update(pruned_counts or {})
    for i in range(len(md.visible)):
        fid = figure_anchor(md, i)
        if fid not in figures:
            continue
        fig = figures[fid]
        counts[fig.fid] += 1
        start = offsets[i]
        if fig.replace_image:
            start = single_images.get((i - 1, fig.fid), start)
        end = offsets[i + 1] if i + 1 < len(offsets) else len(source)
        insert = fig.insert
        if fig.ensure_display and fig.fid not in shown:
            insert = ("![%s](%s)\n\n" % (fig.fid, fig.url) + insert).rstrip()
        if insert:
            if start > 0 and source[max(0, start - 2):start] != "\n\n":
                insert = "\n" + insert
            if i + 1 < len(offsets):
                insert += "\n"
            if end < len(source) and source[end] != "\n":
                insert += "\n"
        edits.append((start, end, insert))

    issues = []
    for fid, count in counts.items():
        if count == 0:
            issues.append(fid + " 在 source.md 中缺少回填锚点")
            if figures[fid].status != "skip":
                figures[fid].blockers.append("清单图号缺少回填锚点")
        elif count > 1:
            issues.append("%s 有 %d 个重复锚点，已逐处回填，请核对。" % (fid, count))
    parts = []
    cursor = 0
    for start, end, value in sorted(edits):
        parts.extend((source[cursor:start], value))
        cursor = end
    parts.append(source[cursor:])
    return "".join(parts), issues


def check_glossary(path: Optional[Path], stage: Path) -> Tuple[str, List[str]]:
    if path is None:
        return "未提供", []
    try:
        import yaml
    except ImportError as exc:
        raise ValueError("校验 glossary.yaml 需要 PyYAML，请运行 py -3.9 -m pip install PyYAML") from exc
    copy = stage / "glossary.yaml"
    shutil.copyfile(path, copy)  # 原始 YAML 的 BOM、注释、引号和换行均保留。
    try:
        data = yaml.safe_load(copy.read_text(encoding="utf-8"))
    except (yaml.YAMLError, UnicodeError) as exc:
        return "未通过", ["error · YAML 解析失败：" + str(exc)]
    if not isinstance(data, dict) or not isinstance(data.get("terms"), list):
        return "未通过", ["error · 顶层必须包含列表字段 terms"]

    problems = ["warning · 顶层多余字段：" + str(key) for key in data if key != "terms"]
    seen: Dict[Tuple[str, str], int] = {}
    for number, entry in enumerate(data["terms"], 1):
        where = "第 %d 条" % number
        if not isinstance(entry, dict):
            problems.append("error · %s必须是映射" % where)
            continue
        for name in TERM_FIELDS:
            if name not in entry:
                problems.append("error · %s缺少字段 %s" % (where, name))
            elif name.endswith("_aliases"):
                if not isinstance(entry[name], list):
                    problems.append("error · %s的 %s 必须为列表" % (where, name))
                elif any(not isinstance(alias, str) for alias in entry[name]):
                    problems.append("error · %s的 %s 列表元素必须为字符串" % (where, name))
            elif not isinstance(entry[name], str) or not entry[name].strip():
                problems.append("error · %s的 %s 必须为非空字符串" % (where, name))
        for key in entry:
            if key not in TERM_FIELDS:
                problems.append("warning · %s多余字段：%s" % (where, key))
        term, domain = entry.get("term"), entry.get("domain")
        if isinstance(term, str) and isinstance(domain, str):
            pair = (term, domain)
            if pair in seen:
                problems.append("error · %s重复键 (term, domain) = (%s, %s)，首次见第 %d 条"
                                % (where, term, domain, seen[pair]))
            else:
                seen[pair] = number
    errors = sum(message.startswith("error") for message in problems)
    status = "未通过" if errors else ("有告警" if problems else "通过")
    return "%s（%d 条记录，%d 个错误，%d 个警告）" % (status, len(data["terms"]), errors, len(problems) - errors), problems


def link_path(base: Path, name: str, published: Optional[Path]) -> Path:
    parts = Path(name).parts
    if published is None or ".." not in parts:
        return base / name
    # 在发布后的目录结构中解释 ..。每个前缀仍检查实际条目，避免先折叠 symlink/..。
    logical = published
    for part in parts:
        if part == "..":
            logical = logical.parent
            continue
        logical = logical / part
        inside = logical.is_relative_to(published)
        entry = base / logical.relative_to(published) if inside else logical
        if entry.is_symlink() or (not inside and entry == base):
            raise ValueError("链接经过符号链接或内部暂存路径")
        if not inside:
            logical = entry.resolve()
    return base / logical.relative_to(published)


def check_document(text: str, root: Path, published: Optional[Path] = None) -> Tuple[List[str], List[str]]:
    md = Markdown(text)
    offsets = line_offsets(md.lines)
    broken = []
    base = root.resolve()
    base_key = os.path.normcase(str(base))
    if published is not None:
        # 发布父目录已创建。用它统一 Windows 短名和长名，文档目录在替换前可能不存在。
        published = published.parent.resolve() / published.name
    for link in markdown_links(md):
        name = local_path(link.target, normalize=False)
        if name is None:
            continue
        line = bisect.bisect_right(offsets, link.start)
        try:
            path = link_path(base, name, published)
            dest = path.resolve()
            common = os.path.commonpath([str(base), str(dest)])
            exists = (os.path.normcase(common) == base_key
                      and not dest.is_relative_to(base / WORK_NAME)
                      and not any(p.is_symlink() for p in (path, *path.parents))
                      and dest.is_file())
        except (OSError, RuntimeError, ValueError):
            exists = False
        if not exists:
            broken.append("第 %d 行 · `%s`" % (line, link.target))
    issues = ["第 %d 行代码围栏未闭合（%s）" % (f.start + 1, f.marker)
              for f in md.fences if f.close is None]
    for i, line in enumerate(md.visible, 1):
        for match in ANCHOR.finditer(line):
            issues.append("第 %d 行有残留锚点 `%s`" % (i, match[0]))
    return broken, issues


CHECKLIST = (
    "按原文核对章节、段落和表格顺序。", "核对各图与原文位置、图号及图题。",
    "逐个打开原图，确认内容可读、比例正确。", "渲染每份 PlantUML，与原图核对节点和连线方向。",
    "核对框内英文缩写、节点映射及指令标识符。", "逐屏核对 UI 规约的控件、状态和交互。",
    "逐条核实不确定项和 TBD 占位符。", "复核所有未完成图片及待确认跳过项。",
    "核对术语的 domain、规范名称及中英文别名。", "从交付目录打开 document.md，确认链接、围栏及渲染结果。",
)


def review_report(doc_id: str, figures: List[Figure], glossary: Tuple[str, List[str]],
                  broken: List[str], issues: List[str], pruned: Optional[List[str]] = None) -> str:
    done = [f.completed_as for f in figures if f.completed_as and not f.blockers and f.status != "skip_candidate"]
    skipped = sum(f.status == "skip" for f in figures)
    pending = ["%s（%s）· %s" % (f.fid, f.status, reason) for f in figures for reason in f.blockers]
    candidates = [f.fid + "（skip_candidate）· 请人工确认是否跳过。"
                  for f in figures if f.status == "skip_candidate"]
    warnings = [f.fid + " · " + w for f in figures for w in f.warnings]
    doubts = [f.fid + " · " + d for f in figures for d in f.doubts]
    metrics = (
        ("总图数", len(figures)), ("已完成数", len(done)),
        ("完成分类", "diagram %d / ui %d / already_spec %d" % tuple(done.count(k) for k in ("diagram", "ui", "already_spec"))),
        ("跳过数", skipped), ("未完成数", len(figures) - len(done) - skipped), ("待确认跳过数", len(candidates)),
        ("断链数", len(broken)), ("疑点总数", len(doubts)), ("术语表状态", glossary[0]),
    )
    lines = ["# %s 交付验收报告" % doc_id, "", "## 汇总看板", "", "| 指标 | 结果 |", "|---|---|"]
    lines.extend("| %s | %s |" % item for item in metrics)
    for title, messages in (("未完成阻塞项", pending), ("待确认跳过项", candidates),
                            ("PlantUML 规范告警", warnings), ("不确定项与 [TBD]", doubts),
                            ("术语表校验问题", glossary[1]), ("Markdown 断链", broken),
                            ("Markdown 语法与锚点问题", issues)):
        lines.extend(["", "## " + title, ""])
        lines.extend(["- " + msg for msg in messages] or ["无"])
    if pruned is not None:
        lines.extend(["", "## 已裁剪非功能章节清单", ""])
        lines.extend(["- " + item for item in pruned] or ["无"])
    lines.extend(["", "## 人工交付验收清单", ""])
    lines.extend("- [ ] " + item for item in CHECKLIST)
    return "\n".join(lines) + "\n"


def safe_replace_dir(src: Path, dst: Path, retries: int = 8, delay: float = 0.05) -> None:
    """同卷改名。仅对 Windows 的拒绝访问和共享冲突，在首次失败后最多重试 retries 次。"""
    attempt = 0
    while True:
        try:
            os.replace(src, dst)
            return
        except PermissionError as exc:
            if getattr(exc, "winerror", None) not in (5, 32) or attempt >= retries:
                raise
            attempt += 1
            time.sleep(delay * attempt)


@contextmanager
def staged_output(target: Path, force: bool) -> Iterator[Path]:
    """同卷的暂存目录也作为单篇文档的发布锁。回滚失败时保留恢复材料。"""
    target.parent.mkdir(parents=True, exist_ok=True)
    work = target.with_name("." + target.name + WORK_NAME)
    try:
        work.mkdir()
    except FileExistsError as exc:
        raise ValueError("存在进行中或中断的组装，请先核对暂存目录：" + str(work)) from exc
    cleanup = True
    try:
        if os.path.lexists(target):
            if not force:
                raise ValueError("交付目录已存在；确认覆盖时使用 --force：" + str(target))
            if not target.is_dir() or target.is_symlink():
                raise ValueError("交付路径必须是普通目录：" + str(target))
            if os.path.lexists(target / WORK_NAME):
                raise ValueError("交付目录中留有旧版暂存目录：" + str(target / WORK_NAME))
        stage = work / "new"
        stage.mkdir()
        yield stage
    except BaseException:
        cleanup = not os.path.lexists(work / "previous")
        raise
    finally:
        if cleanup:
            shutil.rmtree(work)


@contextmanager
def publish(stage: Path, target: Path) -> Iterator[None]:
    """保留人工附件，完成验收报告后一次安装整篇目录。"""
    backup = stage.parent / "previous"
    extras: List[str] = []
    retained: List[str] = []
    had_previous = target.exists()
    if had_previous:
        owned = {os.path.normcase(name) for name in OUTPUT_NAMES}
        with os.scandir(target) as entries:
            extras = [entry.name for entry in entries if os.path.normcase(entry.name) not in owned]
        safe_replace_dir(target, backup)
    try:
        for name in extras:
            safe_replace_dir(backup / name, stage / name)
            retained.append(name)
        yield
        safe_replace_dir(stage, target)
    except BaseException:
        for name in reversed(retained):
            safe_replace_dir(stage / name, backup / name)
        if had_previous:
            safe_replace_dir(backup, target)
        raise


def finalize(doc_dir: Path, output_dir: Path, glossary: Optional[Path] = None, force: bool = False,
             prune_config: Optional[Path] = None, no_prune: bool = False) -> Path:
    doc = doc_dir.resolve(strict=True)
    if not doc.is_dir() or not doc.name:
        raise ValueError("--doc-dir 需要一个具名的文档工作区目录")
    target = output_dir.resolve() / doc.name
    if target.resolve() != target or target.is_relative_to(doc) or doc.is_relative_to(target):
        raise ValueError("交付目录与只读工作区必须分离，且交付目录不能是重定向路径")
    if target.exists() and not force:
        raise ValueError("交付目录已存在；确认覆盖时使用 --force：" + str(target))
    if glossary is None:
        default = doc / "glossary.yaml"
        glossary = default if default.exists() else None
    if glossary is not None and not glossary.is_file():
        raise ValueError("找不到指定的术语表：" + str(glossary))
    sources = [doc / "source.md", doc / "image_manifest.csv"]
    rows = read_manifest(sources[1])
    source = sources[0].read_text(encoding="utf-8").removeprefix("\ufeff")
    rules = None
    if prune_config is not None and not no_prune:
        sources.append(prune_config)
        rules = load_prune_rules(prune_config, doc.name)
    if glossary is not None:
        sources.append(glossary)
    for row in rows:
        if row["asset_path"]:
            sources.append(doc / asset_name(row))
        sources.append(doc / "raw_replies" / (row["image_id"] + ".md"))
    if any(p.absolute().is_relative_to(target) or p.resolve().is_relative_to(target) for p in sources):
        raise ValueError("交付目录包含输入文件，请选择其他 --output-dir")
    with staged_output(target, force) as stage:
        (stage / "assets").mkdir()
        (stage / "diagrams").mkdir()
        terms = check_glossary(glossary, stage)
        figures = [prepare_figure(doc, stage, row) for row in rows]
        figure_map = {f.fid: f for f in figures}
        pruned = None
        counts: Dict[str, int] = {}
        if rules is not None:
            source, pruned, counts = prune_source(source, rules, figure_map, doc.name)
        document, issues = assemble(source, figure_map, counts)
        write_text(stage / "document.md", document)
        # document.md 也可以链接到自己的验收报告。
        write_text(stage / "review_report.md", "")
        with publish(stage, target):
            # 暂存树已包含附件和所有交付文件。退出 with 前写完并关闭验收报告。
            broken, syntax = check_document(document, stage, published=target)
            write_text(stage / "review_report.md", review_report(doc.name, figures, terms, broken, issues + syntax, pruned))
    return target


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="WD2MD A3：从只读工作区组装单篇文档。")
    parser.add_argument("--doc-dir", type=Path, required=True, help="包含 source.md 和 image_manifest.csv 的工作区")
    parser.add_argument("--output-dir", type=Path, default=Path("output"), help="交付根目录（默认 ./output）")
    parser.add_argument("--glossary", type=Path, help="单篇术语表（默认尝试 doc-dir/glossary.yaml）")
    parser.add_argument("--force", action="store_true", help="重新生成已有交付目录中的 A3 产物")
    parser.add_argument("--prune-config", type=Path, help="显式启用指定 YAML 的输出章节裁剪规则")
    parser.add_argument("--no-prune", action="store_true", help="关闭裁剪，优先于 --prune-config")
    args = parser.parse_args(argv)
    try:
        target = finalize(args.doc_dir, args.output_dir, args.glossary, args.force, args.prune_config, args.no_prune)
    except (OSError, ValueError, csv.Error, RuntimeError) as exc:
        print("错误：" + str(exc), file=sys.stderr)
        return 1
    print("已生成 " + str(target / "document.md"))
    print("请查看 " + str(target / "review_report.md"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
