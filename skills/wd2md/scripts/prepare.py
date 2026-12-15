"""WD2MD A1. Build one review workspace from a DOCX or GFM document."""

import argparse
import csv
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from typing import Dict, List, Optional, Tuple
from urllib.parse import quote, unquote, urlsplit


COLUMNS = (
    "image_id", "original_name", "asset_path", "source_type", "anchor_status",
    "image_type", "status", "orig_width", "orig_height", "orig_size_kb",
    "ai_inputs", "notes",
)
VECTORS = {".emf", ".wmf", ".eps", ".svg"}
ORPHAN_HEADING = "## 未定位图片（待人工核对）"
ANCHOR = re.compile(r"\s*<!--\s*WD2MD:FIG:F[0-9]{3,}\s*-->\s*")
FENCE = re.compile(r" {0,3}(`{3,}|~{3,})(.*)$")
QUOTE_PREFIX = re.compile(r"^(?: {0,3}>[ \t]?)+")
UI_SPEC = re.compile(r" {0,3}###\s+界面结构规约(?:\s|$)")
LIST_ITEM = re.compile(r"^( {0,3})(?:[-+*]|\d{1,9}[.)])([ \t]+)")
TABLE_RULE = re.compile(r"\s*:?-+:?\s*")
ATX = re.compile(r" {0,3}#{1,6}(?:\s|$)")
SETEXT = re.compile(r" {0,3}(?:=+|-+)[ \t]*")

# Only a destination is replaced. Labels, titles, HTML attributes and outer
# links around images all stay in their original spelling.
TOKEN = re.compile(
    r"""\\[\\!`<]|<!--|`+|<img(?=[\s/>])(?:[^'"<>]|"[^"]*"|'[^']*')*>"""
    r"|!\[(?:\\.|[^\[\]\\\n]|\[(?:\\.|[^\[\]\\\n])*\])*\]\([ \t]*",
    re.IGNORECASE,
)
ATTRIBUTE = re.compile(r"""([^\s"'<>/=\x60]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'=<>\x60]+))?""")
ANGLE_PATH = re.compile(r"<((?:\\.|[^\\<>\n])*)>")
LINK_END = re.compile(
    r"""(?:[ \t\n]+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?[ \t\n]*\)"""
)
PARAGRAPH_END = re.compile(r"\n[ \t]*\n")


def line_kinds(lines: List[str]) -> Tuple[List[bool], List[bool]]:
    """Identify literal lines and real specification headings/fence openers."""
    literal = [False] * len(lines)
    spec = [False] * len(lines)
    fence = ""
    in_comment = False
    list_indent = 0
    last_indented = -1
    last_nonblank = -1
    for i, line in enumerate(lines):
        body = QUOTE_PREFIX.sub("", line).expandtabs(4)
        if list_indent and body.startswith(" " * list_indent):
            body = body[list_indent:]
        elif body.strip():
            list_indent = 0
        item = LIST_ITEM.match(body) if not fence else None
        if item:
            list_indent += item.end()
            body = body[item.end():]

        marker = FENCE.fullmatch(body)
        if not fence and (in_comment or re.match(r" {0,3}<!--", body)):
            in_comment = "-->" not in body
        elif fence:
            literal[i] = True
            if marker and marker[1].startswith(fence) and not marker[2].strip():
                fence = ""
        elif marker and not (marker[1][0] == "`" and "`" in marker[2]):
            fence = marker[1]
            literal[i] = True
            spec[i] = bool(re.fullmatch(r"plantuml(?:\s+.*)?", marker[2].strip(), re.I))
        elif body.strip() and body.startswith("    ") and (
            i == 0 or literal[i - 1] or not lines[i - 1].strip()
            or ATX.match(lines[i - 1]) or SETEXT.fullmatch(lines[i - 1])
        ):
            # Indented code cannot interrupt a paragraph (e.g. a multiline img tag).
            literal[i] = True
            if last_indented >= 0 and last_nonblank == last_indented:
                for blank in range(last_indented + 1, i):
                    literal[blank] = True
            last_indented = i
        else:
            spec[i] = bool(UI_SPEC.match(body))
        if body.strip():
            last_nonblank = i
    return literal, spec


def md_destination(text: str, pos: int) -> Optional[Tuple[int, int, int]]:
    """Return path start, path end and link end. Bare paths may nest parentheses."""
    if text.startswith("<", pos):
        angle = ANGLE_PATH.match(text, pos)
        if not angle:
            return None
        start, end = angle.span(1)
        pos = angle.end()
    else:
        start = pos
        depth = 0
        while pos < len(text):
            char = text[pos]
            if char.isspace() or (char == ")" and depth == 0):
                break
            if char == "\\" and pos + 1 < len(text):
                pos += 2
                continue
            if char == "(":
                depth += 1
            elif char == ")":
                depth -= 1
            pos += 1
        if depth:
            return None
        end = pos
    close = LINK_END.match(text, pos)
    if close:
        return start, end, close.end()
    return None


def inline_images(text: str) -> List[Tuple[int, int, int, int]]:
    """Find (image start, path start, path end, image end) in ordinary Markdown."""
    found = []
    pos = 0
    paragraph_end = -1
    while True:
        token = TOKEN.search(text, pos)
        if not token:
            return found
        markup = token[0]
        pos = token.end()
        if markup == "<!--":
            close = text.find("-->", pos)
            pos = len(text) if close < 0 else close + 3
        elif markup.startswith("`"):
            if pos > paragraph_end:
                end_para = PARAGRAPH_END.search(text, pos)
                paragraph_end = end_para.start() if end_para else len(text)
            closing = re.compile(r"(?<!`)" + markup + r"(?!`)")
            close = closing.search(text, pos, paragraph_end)
            if close:
                pos = close.end()
        elif markup.startswith("!"):
            dest = md_destination(text, pos)
            if dest:
                start, end, pos = dest
                found.append((token.start(), start, end, pos))
        elif markup.startswith("<"):
            for attr in ATTRIBUTE.finditer(text, token.start() + 4, pos - 1):
                if attr[1].lower() == "src" and attr[2] is not None:
                    start, end = attr.span(2)
                    if text[start] in "\"'":
                        start, end = start + 1, end - 1
                    while start < end and text[start].isspace():
                        start += 1
                    while end > start and text[end - 1].isspace():
                        end -= 1
                    found.append((token.start(), start, end, pos))
                    break


def image_locations(lines: List[str], literal: List[bool]) -> List[Tuple[int, int, int, int]]:
    """Map destinations to document offsets and the opening/closing line of each image."""
    locations = []
    line = offset = 0
    while line < len(lines):
        if literal[line]:
            offset += len(lines[line]) + 1
            line += 1
            continue
        first = line
        while line < len(lines) and not literal[line]:
            line += 1
        chunk = "\n".join(lines[first:line])
        cursor, last_line = 0, first
        for opening, start, end, closing in inline_images(chunk):
            first_line = last_line + chunk.count("\n", cursor, opening)
            last_line = first_line + chunk.count("\n", opening, closing)
            cursor = closing
            locations.append((offset + start, offset + end, first_line, last_line))
        offset += len(chunk) + 1
    return locations


def anchor_boundaries(lines: List[str], literal: List[bool]) -> Dict[int, int]:
    """Keep each pipe table and each underlined Markdown heading in one piece."""
    ends = {}
    for i in range(1, len(lines)):
        if i in ends or literal[i] or literal[i - 1]:
            continue
        body = QUOTE_PREFIX.sub("", lines[i])
        if SETEXT.fullmatch(body):
            row = i - 1
            while row >= 0 and row not in ends and not literal[row]:
                previous = QUOTE_PREFIX.sub("", lines[row])
                if not previous.strip() or ATX.match(previous) or SETEXT.fullmatch(previous):
                    break
                ends[row] = i
                row -= 1
            continue
        if "|" not in body or "|" not in lines[i - 1]:
            continue
        cells = body.strip().strip("|").split("|")
        if not all(TABLE_RULE.fullmatch(cell) for cell in cells):
            continue
        end = i
        while end + 1 < len(lines) and not literal[end + 1] and "|" in lines[end + 1]:
            end += 1
        ends.update((row, end) for row in range(i - 1, end + 1))
    return ends


def protect_source(path: Path, target: Path) -> None:
    target = target.resolve()
    if (path.absolute().is_relative_to(target) or path.parent.resolve().is_relative_to(target)
            or path.resolve().is_relative_to(target)):
        raise ValueError("目标工作区包含输入文档或原图，请改用其他工作区：" + str(path))


def local_path(raw: str, base: Path, media: Optional[Path]) -> Optional[Tuple[Path, str]]:
    # Split URI suffixes before decoding so %23 and %3F remain filename characters.
    if raw.lower().startswith("file:"):
        uri = urlsplit(raw)
        if uri.netloc.lower() not in ("", "localhost"):
            return None
        name = re.sub(r"^/(?=[a-z]:/)", "", unquote(uri.path), flags=re.I)
    elif raw.startswith(("//", "#")) or (
        re.match(r"^[a-z][a-z0-9+.-]*:", raw, re.I) and not re.match(r"^[a-z]:[/\\]", raw, re.I)
    ):
        return None
    else:
        name = unquote(re.split(r"[?#]", raw, maxsplit=1)[0])
    name = re.sub(r"\\([()\[\]<> ])", r"\1", name).replace("\\", "/")
    original = Path(name)
    path = base / original
    if media is not None:
        if not original.is_absolute() and not path.resolve().is_relative_to(media):
            path = media / original
        resolved = path.resolve()
        if resolved.is_relative_to(media):
            return path, resolved.relative_to(media).as_posix()
    if original.is_absolute():
        name = original.relative_to(base).as_posix() if original.is_relative_to(base) else original.name
    else:
        name = original.as_posix()
    return path, name


class Manifest:
    def __init__(self, workspace: Path, source_type: str):
        self.workspace = workspace
        self.source_type = source_type
        self.rows: Dict[Path, Dict[str, str]] = {}
        self.files: Dict[Tuple[int, int], Path] = {}
        self.references: Dict[str, int] = {}

    def add(self, path: Path, original: str, available: bool, referenced: bool,
            has_spec: bool = False) -> Tuple[Dict[str, str], bool]:
        key = path.resolve()
        if available:
            stat = path.stat()
            if stat.st_ino:
                key = self.files.setdefault((stat.st_dev, stat.st_ino), key)
        row = self.rows.get(key)
        fresh = row is None
        if row is None:
            image_id = "F{:03d}".format(len(self.rows) + 1)
            row = dict.fromkeys(COLUMNS, "")
            row.update(image_id=image_id, original_name=original, source_type=self.source_type,
                       anchor_status="unmatched_review", image_type="unknown", status="review")
            if available:
                ext = path.suffix.lower() or ".bin"
                asset = Path("assets") / (image_id + ext)
                shutil.copyfile(path, self.workspace / asset)
                row["asset_path"] = asset.as_posix()
                if referenced:
                    row.update(anchor_status="matched", status="pending")
                else:
                    row["notes"] = "unreferenced_media"
                if ext in VECTORS:
                    row["status"] = "need_convert"
                    row["notes"] = (row["notes"] + " vector_format_needs_png_conversion").strip()
            else:
                row["notes"] = "missing_source_image"
            self.rows[key] = row
            self.references[image_id] = 0
        if referenced:
            self.references[row["image_id"]] += 1
        if has_spec:
            row["image_type"] = "already_spec"
            if available:
                row["status"] = "done"
        return row, fresh

    def write(self) -> None:
        with (self.workspace / "image_manifest.csv").open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=COLUMNS)
            writer.writeheader()
            for row in self.rows.values():
                count = self.references[row["image_id"]]
                if count > 1:
                    reuse = "reference_count={} reuse_count={}".format(count, count - 1)
                    row = dict(row, notes=(row["notes"] + " " + reuse).strip())
                writer.writerow(row)


def nearby_spec(lines: List[str], spec: List[bool], after: int, stop: int) -> bool:
    seen = 0
    for i in range(after + 1, stop):
        if lines[i].strip() and not ANCHOR.fullmatch(lines[i]):
            seen += 1
            if spec[i]:
                return True
            if seen == 15:
                break
    return False


def anchor(image_id: str) -> str:
    return "<!-- WD2MD:FIG:{} -->".format(image_id)


def build_workspace(md: Path, base: Path, media: Optional[Path], stage: Path, target: Path) -> None:
    text = md.read_text(encoding="utf-8").removeprefix("\ufeff")
    lines = text.split("\n")
    if lines[-1] == "":
        lines.pop()
    literal, spec = line_kinds(lines)
    locations = image_locations(lines, literal)
    ends = anchor_boundaries(lines, literal)
    markers: Dict[int, List[str]] = {}
    manifest = Manifest(stage, "md" if media is None else "docx")
    (stage / "assets").mkdir()
    (stage / "raw_replies").mkdir()

    parts = []
    cursor = 0
    for n, (start, end, _, last) in enumerate(locations):
        ref = local_path(text[start:end].replace("&amp;", "&"), base, media)
        if ref is None:
            continue
        path, original = ref
        allowed = media is None or path.resolve().is_relative_to(media)
        available = allowed and path.is_file()
        if media is None and (available or path.is_symlink()):
            protect_source(path, target)
        stop = locations[n + 1][2] if n + 1 < len(locations) else len(lines)
        has_spec = media is None and nearby_spec(lines, spec, last, stop)
        row, fresh = manifest.add(path, original, available, True, has_spec)
        if fresh:
            markers.setdefault(ends.get(last, last), []).append(anchor(row["image_id"]))
        if row["asset_path"]:
            replacement = "./" + row["asset_path"]
        elif media is not None:
            replacement = quote(original)
        else:
            # Preserve the missing link for review, including its Markdown escapes.
            replacement = re.sub(r"\\(?![()\[\]<> ])", "/", text[start:end])
        parts.extend((text[cursor:start], replacement))
        cursor = end
    parts.append(text[cursor:])

    output = []
    blanks = 0
    for i, line in enumerate("".join(parts).split("\n")[:len(lines)]):
        if not literal[i] and ANCHOR.fullmatch(line):
            continue  # Regenerate the reserved standalone marker with its canonical ID.
        if not literal[i]:
            line = line.rstrip(" \t")
        blanks = blanks + 1 if not line and not literal[i] else 0
        if blanks <= 2:
            output.append(line)
        output.extend(markers.get(i, ()))

    orphans = []
    if media is not None:
        for path in sorted(media.rglob("*"), key=lambda p: p.relative_to(media).as_posix()):
            if path.is_file() and path.resolve().is_relative_to(media):
                row, fresh = manifest.add(path, path.relative_to(media).as_posix(), True, False)
                if fresh:
                    orphans.extend(["![{}](./{})".format(row["image_id"], row["asset_path"]),
                                    anchor(row["image_id"]), ""])
    if orphans:
        if output and output[-1] != "":
            output.append("")
        output.extend([ORPHAN_HEADING, ""] + orphans[:-1])
    with (stage / "source.md").open("w", encoding="utf-8", newline="\n") as stream:
        if output:
            stream.write("\n".join(output) + "\n")
    manifest.write()


class PandocUnavailable(Exception):
    pass


def run_pandoc(binary: str, doc: Path, folder: Path, md: Path, media: Path) -> None:
    if Path(binary).is_file():
        binary = str(Path(binary).resolve())
    try:
        subprocess.run([binary, "--version"], cwd=folder, check=True, capture_output=True,
                       encoding="utf-8", errors="replace")
    except (OSError, subprocess.CalledProcessError) as exc:
        raise PandocUnavailable("Pandoc 不可用，请安装 Pandoc 3.x 或检查 --pandoc-bin：" + binary) from exc
    numbering_filter = Path(__file__).resolve().with_name("remove_empty_numbering.lua")
    subprocess.run([binary, str(doc), "-t", "gfm", "--wrap=none",
                    "--lua-filter", str(numbering_filter), "--extract-media=" + media.as_posix(), "-o", str(md)],
                   cwd=folder, check=True, capture_output=True, encoding="utf-8", errors="replace")


def safe_id(value: str) -> str:
    name = re.sub(r"[^\w.-]+", "_", value).strip(" .")
    if not name:
        raise ValueError("文档 ID 清洗后为空，请指定 --doc-id。")
    if re.fullmatch(r"(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\..*)?", name, re.I):
        name = "_" + name
    return name


def check_target(target: Path, force: bool) -> None:
    if any(p.is_symlink() for p in (target, *target.parents)):
        raise ValueError("目标工作区是链接，请选择普通目录：" + str(target))
    if target.exists() and (not force or not target.is_dir()):
        raise ValueError("目标已存在，重建目录需要 --force：" + str(target))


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


def publish(stage: Path, target: Path, force: bool) -> None:
    # Serialize the short directory swap. Build failures cannot remove a prior run.
    lock = target.with_name("." + target.name + ".prepare-lock")
    try:
        lock.mkdir()
    except FileExistsError as exc:
        raise ValueError("工作区正在发布或留有锁目录：" + str(lock)) from exc
    try:
        check_target(target, force)
        if not target.exists():
            safe_replace_dir(stage, target)
            return
        # A failed rollback must leave the old data outside TemporaryDirectory.
        backup = stage.parent.with_name(stage.parent.name + "-previous")
        safe_replace_dir(target, backup)
        try:
            safe_replace_dir(stage, target)
        except BaseException:
            safe_replace_dir(backup, target)
            raise
        shutil.rmtree(backup)
    finally:
        lock.rmdir()


def prepare(doc: Path, work_dir: Path, doc_id: Optional[str], binary: str, force: bool) -> Path:
    if not doc.is_file() or doc.suffix.lower() not in (".md", ".docx"):
        raise ValueError("请输入存在的 .docx 或 .md 文件：" + str(doc))
    if (work_dir / "image_manifest.csv").is_file():
        raise ValueError("--work-dir 应传工作区根目录；此目录已包含单文档清单：" + str(work_dir))
    target = work_dir.absolute() / safe_id(doc.stem if doc_id is None else doc_id)
    check_target(target, force)
    protect_source(doc, target)
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".wd2md-", dir=str(target.parent)) as tmp:
        folder = Path(tmp)
        stage = folder / "workspace"
        stage.mkdir()
        if doc.suffix.lower() == ".docx":
            md, media = folder / "converted.md", folder / "extracted"
            media.mkdir()
            run_pandoc(binary, doc.resolve(), folder, md, media)
            build_workspace(md, folder, media, stage, target)
        else:
            build_workspace(doc, doc.absolute().parent, None, stage, target)
        publish(stage, target, force)
    return target


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="将单个 DOCX 或 Markdown 预处理为 WD2MD 工作区。")
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--work-dir", type=Path, default=Path("work"), help="根目录，输出到其下的 <doc-id> 子目录")
    parser.add_argument("--doc-id")
    parser.add_argument("--pandoc-bin", default="pandoc")
    parser.add_argument("--force", action="store_true", help="重建已有工作区（包括 raw_replies）。")
    args = parser.parse_args(argv)
    try:
        target = prepare(args.input, args.work_dir, args.doc_id, args.pandoc_bin, args.force)
    except PandocUnavailable as exc:
        print(exc, file=sys.stderr)
        return 2
    except subprocess.CalledProcessError as exc:
        print("Pandoc 转换失败（{}）：{}".format(exc.returncode, (exc.stderr or "").strip()), file=sys.stderr)
        return 1
    except (OSError, ValueError, RuntimeError) as exc:
        print("预处理失败：" + str(exc), file=sys.stderr)
        return 1
    print(target)
    return 0


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
