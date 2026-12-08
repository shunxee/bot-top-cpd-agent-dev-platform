from __future__ import annotations

import argparse
import csv
import difflib
import os
import re
import stat
import sys
import tempfile
from pathlib import Path
from typing import Iterator, List, Optional, Set, Tuple

if __package__:
    from . import finalize
else:
    import finalize


META_RE = finalize.META
ZH_BOX_RE = finalize.NODE  # 包含 object、state，与回填告警使用同一套声明和汉字判定。
UI_HEADING_RE = re.compile(r"^ {0,3}#{2,3}[ \t]+界面结构规约\s*$")
MAPPING_HEADING_RE = re.compile(r"^ {0,3}#{2,3}[ \t]+术语(?:与节点)?映射表\s*[：:]?\s*#*\s*$")
DIRECTION_RE = re.compile(r"^\s*(?:top\s+to\s+bottom|left\s+to\s+right)\s+direction\b", re.I)
SEQ_DECL = re.compile(r"^\s*(?:participant|actor|boundary|control|entity|database|collections|queue)\s+\S", re.I)
SEQ_ONLY = re.compile(r"^\s*(?:participant|autonumber|activate|deactivate)\b", re.I)
BAD_ARROW_RE = re.compile(r"(?:-\.->|-\./->|-\.-|/->|<-/|==>)")
QUOTED = re.compile(r'"(?:[^"\\]|\\.)*"')
STEREOTYPE_RE = re.compile(r"<<[^<>]*>>")
DECL_LINE_RE = re.compile(
    r'^\s*(?:participant|actor|boundary|control|entity|database|collections|queue|class|interface|'
    r'abstract\s+class|enum|component|rectangle|package|node|object|state)\s+'
    # Actor 也可作为连线端点；后接可选的引号多重性和箭头时仍须校验连线。
    r'(?!(?:""\s*)?(?:o[-.]|[-.*=/|]|<[|.-]))(?=["\w$\[])', re.I
)
EDGE = re.compile(r'^\s*(?:[\w$]+(?:\.[\w$]+)*|"[^"]*"|\[[^]]+\])(?:\s+"[^"]*")?\s*'
                  r'(?P<arrow>[*o]?(?:[<|.*=/\->]+)(?:[ox](?=\s|$))?)\s*'
                  r'(?:"[^"]*"\s+)?(?:[\w$]+(?:\.[\w$]+)*|"[^"]*"|\[[^]]+\])(?:\s|:|$)')
GRAPH_ARROWS = {"-->", "..>", "<-->", "<..>", "--", "..", "->", "--|>", "<|--", "..|>", "<|..",
                "*--", "--*", "o--", "--o"}
SEQ_ARROWS = {"->", "-->", "->>", "-->>", "->x"}
START = re.compile(r"^\s*@startuml(?:\s|$)", re.I)
END = re.compile(r"^\s*@enduml\s*$", re.I)


def comment_offset(line: str) -> Optional[int]:
    """返回引号外、由空白引入的单引号位置；字符串中的转义引号不结束字符串。"""
    quoted = escaped = False
    for i, char in enumerate(line):
        if escaped:
            escaped = False
        elif quoted and char == "\\":
            escaped = True
        elif char == '"':
            quoted = not quoted
        elif char == "'" and not quoted and i and line[i - 1].isspace() and line[:i].strip():
            return i
    return None


def statements(lines: List[str], start: int, end: int) -> Iterator[Tuple[int, str]]:
    """忽略独立注释、PlantUML 块注释和多行 note 文本。"""
    terminator = ""
    for i in range(start, end):
        line = lines[i]
        value = line.strip()
        if terminator:
            if (terminator == "'/" and "'/" in value) or value.lower() == terminator:
                terminator = ""
            continue
        if value.startswith("/'"):
            if "'/" not in value[2:]:
                terminator = "'/"
            continue
        if re.match(r"^(?:note|[hr]note)\b", value, re.I) and ":" not in value and '"' not in value:
            terminator = "end " + value.split()[0].lower()
            continue
        if value and not value.startswith("'"):
            yield i, line


def lint_file(path: Path, manifest_ids: Optional[Set[str]] = None, *, allow_legacy_seq: bool = False) -> List[str]:
    text = path.read_text(encoding="utf-8-sig")
    md = finalize.Markdown(text)
    issues: List[str] = []

    def issue(line, message):
        issues.append("%s:%d %s" % (path.name, line + 1, message))

    meta = {}
    for i, visible in enumerate(md.visible):
        match = META_RE.fullmatch(md.lines[i]) if visible.strip() else None
        if not match:
            continue
        key, value = match[1].lower(), match[2]
        if key in meta:
            issue(i, "重复的元数据 " + key)
        elif i >= 8:
            issue(i, "元数据须在顶部前 8 行：" + key)
        else:
            meta[key] = value if key == "image_id" else value.lower()

    fid = meta.get("image_id", "")
    if not re.fullmatch(r"F[0-9]{3,}", fid) or fid != path.stem:
        issue(0, "缺少或无效的 image_id，须与文件名一致")
    if manifest_ids is not None and fid and fid not in manifest_ids:
        issue(0, "image_id 不在 image_manifest.csv：" + fid)
    kind = meta.get("image_type", "")
    if kind not in ("diagram", "ui"):
        issue(1, "缺失或非法 image_type（仅允许 diagram 或 ui）")
        return issues

    subtype = meta.get("diagram_subtype", "")
    if subtype == "seq" and kind != "diagram":
        issue(1, "diagram_subtype: seq 要求 image_type: diagram")
    if kind == "ui":
        heading = next((i for i, line in enumerate(md.visible) if UI_HEADING_RE.fullmatch(line)), None)
        if heading is None:
            issue(0, "UI 回复缺少精确标题 '## 界面结构规约' 或 '### 界面结构规约'")
            return issues
        header = heading + 1
        while header < len(md.lines) and not md.lines[header].strip():
            header += 1
        pair = md.visible[header:header + 2]
        if (len(pair) != 2 or not finalize.TABLE_ROW.fullmatch(pair[0])
                or not finalize.TABLE_DIVIDER.fullmatch(pair[1]) or not finalize.has_table(pair)
                or not finalize.parse_reply(text).ui):
            issue(header, "界面结构规约标题后须紧接表头和有效的 Markdown 表格分隔行")
        return issues

    for fence in md.fences:
        if fence.language == "mermaid":
            issue(fence.start, "检测到禁止的 mermaid 代码块")
    blocks = [f for f in md.fences if f.language == "plantuml"]
    if len(blocks) != 1 or blocks[0].close is None:
        issue(0, "需要且仅允许一个闭合的 plantuml 围栏代码块")
        return issues
    fence = blocks[0]
    body = list(statements(md.lines, fence.start + 1, fence.close))
    if (len(body) < 2 or not START.match(body[0][1]) or not END.fullmatch(body[-1][1])
            or sum(bool(START.match(line)) for _, line in body) != 1
            or sum(bool(END.fullmatch(line)) for _, line in body) != 1):
        issue(fence.start, "需要一对完整的 @startuml ... @enduml 指令")
        return issues

    is_seq = subtype == "seq"
    if is_seq and not any(SEQ_DECL.match(line) for _, line in body):
        issue(fence.start, "标记 seq 的图缺少参与者声明")
    unmarked_seq = not is_seq and any(SEQ_ONLY.match(line) for _, line in body)
    if unmarked_seq and not allow_legacy_seq:
        issue(fence.start, "检测到时序图声明或指令，缺少 diagram_subtype: seq")
    allowed_arrows = SEQ_ARROWS if is_seq or (allow_legacy_seq and unmarked_seq) else GRAPH_ARROWS
    for i, line in body[1:-1]:
        offset = comment_offset(line)
        if offset is not None:
            issue(i, "PlantUML 行尾注释应移至上一行独立行")
            line = line[:offset]
        # 构造型和显示名可以包含空格；只有连线语句需要解析端点之间的箭头。
        syntax = STEREOTYPE_RE.sub("", QUOTED.sub('""', line)).split(":", 1)[0]
        edge = None if DECL_LINE_RE.match(syntax) else EDGE.match(syntax)
        if BAD_ARROW_RE.search(syntax) or (edge and edge["arrow"] not in allowed_arrows):
            issue(i, "非法/Mermaid 箭头语法：" + line.strip())
        node = ZH_BOX_RE.match(line)
        if node and finalize.chinese_node(node, subtype):
            issue(i, "容器/节点/类声明引号内禁止中文：" + node[2])
        if is_seq and DIRECTION_RE.match(line):
            issue(i, "时序图（seq）禁止使用 direction 指令")
    if is_seq:
        for i, value in enumerate(md.visible):
            if MAPPING_HEADING_RE.fullmatch(value):
                issue(i, "时序图（seq）应去掉下方术语与节点映射表")
    return issues


def fix_file(path: Path, dry_run: bool) -> None:
    if path.suffix.lower() != ".md" or path.is_symlink():
        raise ValueError("请指定普通 Markdown 回复文件")
    original = path.read_bytes()
    text = original.decode("utf-8-sig")
    lines = text.splitlines(keepends=True)
    bodies = [line.rstrip("\r\n") for line in lines]
    md = finalize.Markdown("\n".join(bodies))
    changed = list(lines)
    for fence in md.fences:
        if fence.language != "plantuml" or fence.close is None:
            continue
        for i, line in statements(bodies, fence.start + 1, fence.close):
            pos = comment_offset(line)
            if pos is not None:
                ending = lines[i][len(line):]
                indent = line[:len(line) - len(line.lstrip())]
                changed[i] = indent + line[pos:] + ending + line[:pos].rstrip() + ending
    if changed == lines:
        print("无需修复：" + str(path))
        return
    if dry_run:
        sys.stdout.writelines(difflib.unified_diff(lines, "".join(changed).splitlines(True),
                                                  fromfile=str(path), tofile=str(path)))
        return
    encoding = "utf-8-sig" if original.startswith(b"\xef\xbb\xbf") else "utf-8"
    stream = tempfile.NamedTemporaryFile(dir=path.parent, delete=False)
    temp = Path(stream.name)
    try:
        with stream:
            stream.write("".join(changed).encode(encoding))
        os.chmod(temp, stat.S_IMODE(path.stat().st_mode))
        if path.read_bytes() != original:
            raise ValueError("回复文件已变化，请重新执行")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)
    print("已修复：" + str(path))


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="WD2MD 单图回复静态门禁")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--doc-dir", type=Path, help="只读检查工作区的 raw_replies")
    mode.add_argument("--fix-trailing-comments", type=Path, metavar="FILE", help="仅修复指定回复的行尾注释")
    parser.add_argument("--check-manifest", action="store_true", help="核对回复图号存在于 12 列清单")
    parser.add_argument("--allow-legacy-seq", action="store_true", help="配合 --doc-dir 兼容未标记 seq 的旧版英文时序图")
    parser.add_argument("--dry-run", action="store_true", help="仅显示单文件注释修复差异")
    args = parser.parse_args(argv)
    if args.dry_run and not args.fix_trailing_comments or args.check_manifest and not args.doc_dir:
        parser.error("--dry-run 配合 --fix-trailing-comments；--check-manifest 配合 --doc-dir")
    if args.allow_legacy_seq and not args.doc_dir:
        parser.error("--allow-legacy-seq 需配合 --doc-dir")
    try:
        if args.fix_trailing_comments:
            fix_file(args.fix_trailing_comments, args.dry_run)
            return 0
        replies = args.doc_dir / "raw_replies"
        if not replies.is_dir():
            raise ValueError("目录不存在：" + str(replies))
        ids = None
        if args.check_manifest:
            ids = {row["image_id"] for row in finalize.read_manifest(args.doc_dir / "image_manifest.csv")}
        files = sorted(replies.glob("*.md"))
        issues = [message for path in files for message in lint_file(path, ids, allow_legacy_seq=args.allow_legacy_seq)]
    except (OSError, ValueError, csv.Error) as exc:
        print("[ERROR] " + str(exc), file=sys.stderr)
        return 2
    for message in issues:
        print("[ISSUE] " + message)
    print("SCANNED_FILES: %d | TOTAL_ISSUES: %d" % (len(files), len(issues)))
    return 1 if issues else 0


if __name__ == "__main__":
    sys.exit(main())
