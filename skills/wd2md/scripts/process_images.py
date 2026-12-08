"""为 WD2MD 工作区生成视觉模型输入。用 --help 查看参数。"""

import argparse
import csv
import io
import math
import os
import re
import shutil
import stat
import tempfile
import time
import zlib
from contextlib import ExitStack, contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Sequence, Set, Tuple

from PIL import Image


FIELDS = (
    "image_id", "original_name", "asset_path", "source_type", "anchor_status",
    "image_type", "status", "orig_width", "orig_height", "orig_size_kb",
    "ai_inputs", "notes",
)
ACTIVE = {"pending", "ready_for_ai", "review"}
PROTECTED = {"done", "skip", "need_convert"}
TASK_GROUPS = (
    ("ready_for_ai", "待 AI 识别"),
    ("skip_candidate", "小图待人工确认"),
    ("need_convert", "需人工转换"),
    ("review", "需人工复核"),
)
A2_NOTE = re.compile(
    r"asset_file_missing|asset_path_outside_assets|pillow_decode_failed|"
    r"exceeds_max_kb_at_min_readable_size|exceeds_max_kb_after_opt|small_image_filter\(\d+x\d+, \d+\.\dKB\)|"
    r"sliced\(overview\+\d+_tiles\)"
)
RESAMPLE = getattr(Image, "Resampling", Image).LANCZOS
Row = Dict[str, str]
Box = Tuple[int, int, int, int]
FORMATS = {".png": "PNG", ".jpg": "JPEG", ".jpeg": "JPEG", ".webp": "WEBP"}
try:
    ADAPTIVE = Image.Palette.ADAPTIVE
except AttributeError:  # Pillow < 9.1
    ADAPTIVE = Image.ADAPTIVE
COORD = r"[+eE0-9.,\s-]+"
CROP_NOTE = re.compile(r"(?<![^;])\s*cropped\(\d+:(" + COORD + r"(?:;" + COORD + r")*)\)(?=;|$)")



@dataclass(frozen=True)
class Limits:
    max_side: int = 0
    max_kb: float = 900
    min_px: int = 80
    min_kb: float = 5
    tile_size: int = 1200
    overlap: int = 100

    def validate(self) -> None:
        if self.max_side < 0 or self.tile_size <= 0:
            raise ValueError("max-side must be nonnegative and tile-size positive")
        if self.min_px < 0:
            raise ValueError("min-px must be nonnegative")
        if not (0 <= self.overlap < self.tile_size):
            raise ValueError("overlap must satisfy 0 <= overlap < tile-size")
        for value in (self.max_kb, self.min_kb):
            if not math.isfinite(value):
                raise ValueError("thresholds must be finite")
        if self.max_kb <= 0 or self.min_kb < 0:
            raise ValueError("max-kb must be positive, min-kb nonnegative")


class ReadabilityLimit(Exception):
    """在可读分辨率下没有任何候选编码符合体积限制。"""

    def __init__(self, whole: Optional[str] = None) -> None:
        super().__init__("exceeds_max_kb_after_opt")
        self.whole = whole


def read_manifest(path: Path) -> List[Row]:
    with path.open("r", encoding="utf-8", newline="") as stream:
        # A1 使用 UTF-8，也接受经 Windows 编辑器加过 BOM 的清单。
        if stream.read(1) != "\ufeff":
            stream.seek(0)
        reader = csv.DictReader(stream, strict=True)
        if reader.fieldnames != list(FIELDS):
            raise ValueError("image_manifest.csv: expected the 12 A1 columns in order")
        rows = []
        seen = set()
        for row in reader:
            image_id = row["image_id"]
            if None in row or None in row.values():
                raise ValueError("wrong column count at CSV line %d" % reader.line_num)
            if not re.fullmatch(r"F[0-9]+", image_id) or image_id in seen:
                raise ValueError("invalid or duplicate image_id at CSV line %d" % reader.line_num)
            for field in ("asset_path", "ai_inputs"):
                row[field] = row[field].replace("\\", "/")
            seen.add(image_id)
            rows.append(row)
    return rows


def set_result(row: Row, status: str, note: str = "", names: Sequence[str] = ()) -> None:
    row["status"] = status
    row["ai_inputs"] = ";".join("ai_images/" + name for name in names)
    # 重跑只替换 A2 自己的状态标记，保留 A1 和人工备注（包括其中的分号）。
    # 裁切标记内部也含分号，先整体移除机器生成的段。
    parts = []
    tokens = re.finditer(r"(?:^|;)(" + CROP_NOTE.pattern + r"|[^;]*)", row["notes"])
    for token in tokens:
        part = token.group(1)
        if not A2_NOTE.fullmatch(part.strip()) and not CROP_NOTE.fullmatch(part):
            parts.append(part)
    kept = ";".join(parts)
    row["notes"] = kept + ("; " if kept and note else "") + note


def white_rgb(image: Image.Image) -> Image.Image:
    if image.mode == "RGB" and "transparency" not in image.info:
        return image
    rgba = image.convert("RGBA")
    white = Image.new("RGB", image.size, "white")
    white.paste(rgba, mask=rgba.getchannel("A"))
    return white


def encoded(image: Image.Image, fmt: str, **options: int) -> bytes:
    with io.BytesIO() as buf:
        image.save(buf, fmt, optimize=True, **options)
        return buf.getvalue()


def candidates(view: Image.Image, kind: str) -> Iterator[Tuple[str, bytes]]:
    if kind == "crop":
        palette = view.convert("P", palette=ADAPTIVE, colors=64)
        yield ".png", min(encoded(palette, "PNG"), encoded(view, "PNG"), key=len)
    elif kind != "overview":
        if kind == "whole":
            for count in (128, 64):
                palette = view.convert("P", palette=ADAPTIVE, colors=count)
                yield ".png", encoded(palette, "PNG")
        # 显式网格保留原有的无损 PNG 优先策略。
        yield ".png", encoded(view, "PNG")
    if max(view.size) <= 65500:  # JPEG 编码器尺寸上限
        for quality in (88, 80, 72):
            yield ".jpg", encoded(view, "JPEG", quality=quality)


def save_bounded(image: Image.Image, stage: Path, stem: str, limits: Limits,
                 kind: str = "whole") -> str:
    rgb = white_rgb(image)
    longest = max(rgb.size)
    cap = limits.max_side or longest
    if kind == "overview":
        cap = min(cap, limits.tile_size)
    side = longest if kind == "crop" else min(cap, longest)
    floor = side if kind == "crop" else min(800, side)
    budget = limits.max_kb * 1024
    while True:
        size = tuple(max(1, (n * side + longest // 2) // longest) for n in rgb.size)
        view = rgb if size == rgb.size else rgb.resize(size, RESAMPLE)
        for extension, data in candidates(view, kind):
            if len(data) <= budget:
                dest = stage / (stem + extension)
                dest.write_bytes(data)
                return dest.name
        if side == floor:
            raise ReadabilityLimit()
        side = max(floor, side * 85 // 100)


def crop_box(raw: str, size: Tuple[int, int]) -> Box:
    try:
        if not re.fullmatch(COORD, raw):
            raise ValueError
        values = [float(part) for part in raw.split(",")]
    except ValueError:
        raise ValueError("invalid crop coordinates: " + raw) from None
    if len(values) != 4 or not all(math.isfinite(v) for v in values):
        raise ValueError("expected four finite crop coordinates: " + raw)
    w, h = size
    if all(0 <= v <= 1 for v in values):
        values = [v * scale for v, scale in zip(values, (w, h, w, h))]
    x0, y0, x1, y1 = values
    if not (0 <= x0 < x1 <= w and 0 <= y0 < y1 <= h):
        raise ValueError("crop outside source or empty: " + raw)
    box = (round(x0), round(y0), round(x1), round(y1))
    if box[0] >= box[2] or box[1] >= box[3]:
        raise ValueError("crop empty after pixel rounding: " + raw)
    return box


def tile_starts(length: int, size: int, overlap: int) -> List[int]:
    last = max(0, length - size)
    return list(range(0, last, size - overlap)) + [last]


PNG_SIGNATURE = bytes.fromhex("89504e470d0a1a0a")
PNG_END = bytes.fromhex("0000000049454e44ae426082")
# A bad checksum on descriptive metadata can cause strict Image.open to fail
# before it reaches IDAT. Never discard palette, transparency or colour data.
DESCRIPTIVE_CHUNKS = {b"tEXt", b"zTXt", b"iTXt", b"pHYs", b"tIME"}


def png_scanline_bytes(header: memoryview) -> int:
    """Expected decompressed size, including one filter byte per nonempty pass row."""
    width = int.from_bytes(header[:4], "big")
    height = int.from_bytes(header[4:8], "big")
    if Image.MAX_IMAGE_PIXELS and width * height > 2 * Image.MAX_IMAGE_PIXELS:
        raise ValueError("PNG exceeds Pillow pixel limit")
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}
    bits = header[8] * channels[header[9]]
    if header[12] == 0:
        return height * (1 + (width * bits + 7) // 8)
    if header[12] != 1:
        raise ValueError("invalid PNG interlace method")
    adam7 = ((0, 0, 8, 8), (4, 0, 8, 8), (0, 4, 4, 8), (2, 0, 4, 4),
             (0, 2, 2, 4), (1, 0, 2, 2), (0, 1, 1, 2))
    total = 0
    for x, y, dx, dy in adam7:
        if width > x and height > y:
            columns = (width - x + dx - 1) // dx
            rows = (height - y + dy - 1) // dy
            total += rows * (1 + (columns * bits + 7) // 8)
    return total


def png_input(asset: Path, stage: Path, image_id: str) -> Path:
    """Check chunk boundaries/CRCs and the IDAT stream; repair only a staged copy."""
    if asset.suffix.lower() != ".png":
        return asset
    data = memoryview(asset.read_bytes())
    if data[:8] != PNG_SIGNATURE:
        raise ValueError("invalid PNG signature")
    pos = 8
    kept = []
    damaged_metadata = False
    stream = zlib.decompressobj()
    pixel_budget = 0
    while True:
        remaining = len(data) - pos
        if remaining < 12:
            if not PNG_END.startswith(data[pos:]):
                raise ValueError("incomplete PNG chunk")
            complete = False
            break
        length = int.from_bytes(data[pos:pos + 4], "big")
        kind = bytes(data[pos + 4:pos + 8])
        end = pos + length + 12
        if end > len(data):
            raise ValueError("incomplete PNG payload")
        if pos == 8:
            if kind != b"IHDR" or length != 13:
                raise ValueError("missing PNG header")
            pixel_budget = png_scanline_bytes(data[pos + 8:pos + 21])
        crc = int.from_bytes(data[end - 4:end], "big")
        if zlib.crc32(data[pos + 4:end - 4]) != crc:
            if kind not in DESCRIPTIVE_CHUNKS:
                raise ValueError("bad PNG chunk checksum")
            damaged_metadata = True
        else:
            kept.append((pos, end))
        if kind == b"IDAT":
            for start in range(pos + 8, end - 4, 65536):
                block = data[start:min(start + 65536, end - 4)]
                while block and not stream.eof:
                    pixel_budget -= len(stream.decompress(block, 65536))
                    if pixel_budget < 0:
                        raise ValueError("invalid PNG pixel stream")
                    block = stream.unconsumed_tail
        if kind == b"IEND":
            if length:
                raise ValueError("invalid PNG end")
            complete = True
            break
        pos = end
    if not stream.eof or pixel_budget != 0:
        raise ValueError("incomplete PNG pixel stream")
    if complete and not damaged_metadata:
        return asset
    repaired = stage / (image_id + ".source.png")
    with repaired.open("wb") as out:
        out.write(PNG_SIGNATURE)
        for start, end in kept:
            out.write(data[start:end])
        if not complete:
            out.write(PNG_END)
    return repaired


def retry_decode(row: Row) -> bool:
    return (row["status"] == "need_convert" and Path(row["asset_path"]).suffix.lower() == ".png"
            and "pillow_decode_failed" in (part.strip() for part in row["notes"].split(";")))


def make_inputs(image: Image.Image, asset: Path, byte_count: int, stage: Path,
                image_id: str, limits: Limits, sliced: bool,
                crops: Sequence[str]) -> Tuple[List[str], str]:
    width, height = image.size
    if not sliced:
        ext = asset.suffix.lower()
        # 合规整图在编码前直接返回原字节，所有编码候选都无法令它膨胀。
        if (FORMATS.get(ext) == image.format and byte_count <= limits.max_kb * 1024
                and (not limits.max_side or max(image.size) <= limits.max_side)):
            name = image_id + ext
            dest = stage / name
            shutil.copy2(asset, dest)
            if os.name == "nt" and not dest.stat().st_mode & stat.S_IWRITE:
                dest.chmod(stat.S_IWRITE)  # 原图只读属性不应阻止副本下次被替换。
        else:
            name = save_bounded(image, stage, image_id, limits)
        names = [name]
        for index, raw in enumerate(crops, 1):
            with image.crop(crop_box(raw, image.size)) as region:
                stem = "%s_crop%02d" % (image_id, index)
                try:
                    names.append(save_bounded(region, stage, stem, limits, "crop"))
                except ReadabilityLimit as exc:
                    # 正文整图已合规，仅撤掉不完整的补读组。
                    raise ReadabilityLimit(name) from exc
        note = "cropped(%d:%s)" % (len(crops), ";".join(crops)) if crops else ""
        return names, note

    names = [save_bounded(image, stage, image_id + "_overview", limits, "overview")]
    xs = tile_starts(width, limits.tile_size, limits.overlap)
    ys = tile_starts(height, limits.tile_size, limits.overlap)
    for row, y in enumerate(ys, 1):
        for col, x in enumerate(xs, 1):
            box = (x, y, min(x + limits.tile_size, width), min(y + limits.tile_size, height))
            with image.crop(box) as tile:
                stem = "%s_r%dc%d" % (image_id, row, col)
                names.append(save_bounded(tile, stage, stem, limits, "tile"))
    return names, "sliced(overview+%d_tiles)" % (len(names) - 1)


def process_row(row: Row, doc: Path, assets: Path, stage: Path, limits: Limits,
                sliced: bool, crops: Sequence[str]) -> List[str]:
    retry = retry_decode(row)
    if row["status"] in PROTECTED and not retry:
        return []
    rel = row["asset_path"].replace("\\", "/")
    asset = doc / rel
    try:
        asset = asset.resolve()
        exists = bool(rel.strip()) and asset.is_file()
    except (OSError, RuntimeError, ValueError):
        exists = False  # 失效链接、链接环或不可用路径也交给人工核对。
    if not exists or not asset.is_relative_to(assets):
        note = "asset_path_outside_assets" if exists else "asset_file_missing"
        row["orig_width"] = row["orig_height"] = row["orig_size_kb"] = ""
        set_result(row, "review", note)
        return []
    if row["status"] not in ACTIVE and not retry:
        return []  # 已入人工确认队列的小图由人工决定是否改回 pending。

    byte_count = asset.stat().st_size
    row["orig_size_kb"] = "%.1f" % (byte_count / 1024)
    with ExitStack() as handles:
        try:
            source = png_input(asset, stage, row["image_id"])
            image = handles.enter_context(Image.open(source))
            image.load()  # 必须实际解码，不能仅凭可读的文件头直接复制。
        except Exception as exc:
            if isinstance(exc, OSError) and exc.errno is not None:
                raise  # Access or staging failure: preserve the previous publication.
            # Pillow 格式插件的解码异常并不都继承自 OSError。
            row["orig_width"] = row["orig_height"] = ""
            set_result(row, "need_convert", "pillow_decode_failed")
            return []
        row["orig_width"], row["orig_height"] = str(image.width), str(image.height)
        for raw in crops:
            crop_box(raw, image.size)
        if max(image.size) < limits.min_px or byte_count < limits.min_kb * 1024:
            note = "small_image_filter(%dx%d, %sKB)" % (image.width, image.height, row["orig_size_kb"])
            set_result(row, "skip_candidate", note)
            return []
        try:
            names, note = make_inputs(image, source, source.stat().st_size, stage, row["image_id"], limits, sliced, crops)
        except ReadabilityLimit as exc:
            names = [exc.whole] if exc.whole else []
            set_result(row, "review", "exceeds_max_kb_after_opt", names)
            return names
    set_result(row, "ready_for_ai", note, names)
    return names


def tasks_markdown(rows: List[Row]) -> str:
    groups: Dict[str, List[str]] = {k: [] for k in ("whole", "crop", "grid", "review", "small")}
    for row in rows:
        status = row["status"]
        if status not in ("ready_for_ai", "review", "need_convert", "skip_candidate"):
            continue
        ident = row["image_id"]
        paths = row["ai_inputs"].replace("\\", "/").split(";")
        entry = ["- [ ] **%s** (%s) → `raw_replies/%s.md`" % (ident, status, ident)]
        if status == "ready_for_ai":
            entry.append("  - %s × %s px，%s KB" % (row["orig_width"], row["orig_height"], row["orig_size_kb"]))
            coords = CROP_NOTE.search(row["notes"])
            if coords:
                key = "crop"
                entry.append("  - 整图 `%s`" % paths[0])
                for path, raw in zip(paths[1:], coords.group(1).split(";")):
                    entry.append("  - 局部图 `%s`，原图坐标 `%s`" % (path, raw))
            else:
                key = "grid" if paths[0].startswith("ai_images/" + ident + "_overview.") else "whole"
                entry.extend("  - `%s`" % path for path in paths)
        else:
            key = "small" if status == "skip_candidate" else "review"
            if row["ai_inputs"]:
                entry.extend("  - 输入参考 `%s`" % path for path in paths)
            entry.append("  - 原图参考 `%s` %s" % (row["asset_path"].replace("\\", "/"),
                                                   " ".join(row["notes"].splitlines())))
        groups[key].extend(entry)
    lines = ["# 图片识别任务队列"]
    for key, title in (("whole", "待识别整图队列（人工 5 秒分流：普通图走快车道 / 高密图走 Pass 1-3）"),
                       ("crop", "含定向局部补读图（局部图仅用于补读 TBD，不替代整图）"),
                       ("grid", "显式网格切片队列（先读概览，再按行列顺序读切片）"),
                       ("review", "需人工复核（review / need_convert）"),
                       ("small", "小图待人工确认（skip_candidate）")):
        if key != "grid" or groups[key]:
            lines.extend(["", "## " + title, ""] + (groups[key] or ["（无）"]))
    return "\n".join(lines) + "\n"


@contextmanager
def workspace_lock(output: Path) -> Iterator[None]:
    """不同参数的 A2 进程不可交错提交。关闭句柄或进程退出时释放。"""
    if os.name == "nt":
        fd = os.open(output / ".process_images.lock",
                     os.O_CREAT | os.O_EXCL | os.O_RDWR | os.O_TEMPORARY, 0o600)
    else:
        import fcntl
        fd = os.open(output, os.O_RDONLY)
    try:
        if os.name != "nt":
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield
    finally:
        os.close(fd)


def replace_or_remove(source: Optional[Path], dest: Path, retries: int = 8, delay: float = 0.05) -> None:
    """原子替换单个文件，source 为空时移除文件。仅重试 Windows 错误 5 和 32。"""
    attempt = 0
    while True:
        try:
            if source is None:
                dest.unlink(missing_ok=True)
            else:
                os.replace(source, dest)
            return
        except PermissionError as exc:
            if getattr(exc, "winerror", None) not in (5, 32) or attempt >= retries:
                raise
            attempt += 1
            time.sleep(delay * attempt)


def publish(updates: List[Tuple[Optional[Path], Path]], stage: Path) -> None:
    """逐文件原子发布，失败或中断时恢复此前已发布的文件。"""
    backups = stage / "backups"
    backups.mkdir()
    changed = []
    try:
        for index, (source, dest) in enumerate(updates):
            backup = None
            if os.path.lexists(dest):
                backup = backups / str(index)
                shutil.copy2(dest, backup, follow_symlinks=False)
            replace_or_remove(source, dest)
            changed.append((dest, backup))
    except BaseException:
        for dest, backup in reversed(changed):
            replace_or_remove(backup, dest)
        raise


def process_workspace(doc_dir: Path, limits: Limits, slice_ids: Optional[Set[str]] = None,
                      crops: Optional[Dict[str, List[str]]] = None) -> List[Row]:
    limits.validate()
    doc = doc_dir.resolve()
    manifest, tasks = doc / "image_manifest.csv", doc / "ai_tasks.md"
    assets, output = (doc / "assets").resolve(), doc / "ai_images"
    if output.resolve() != output or output.is_relative_to(assets) or assets.is_relative_to(output):
        raise ValueError("ai_images must be a separate workspace directory, disjoint from assets")
    if not manifest.is_file():
        raise FileNotFoundError(manifest)
    output.mkdir(exist_ok=True)
    with workspace_lock(output), tempfile.TemporaryDirectory(dir=output) as tmp, ExitStack() as cleanup:
        stage = Path(tmp)
        rows = read_manifest(manifest)
        slice_ids = slice_ids or set()
        crops = crops or {}
        unknown = (slice_ids | set(crops)) - {row["image_id"] for row in rows}
        if unknown:
            raise ValueError("unknown image_id: " + ", ".join(sorted(unknown)))
        if slice_ids.intersection(crops):
            raise ValueError("--slice-ids and --crop conflict: " + ", ".join(sorted(slice_ids.intersection(crops))))
        # 校验整个命令再处理，含受保护行；非法裁切不可导致部分发布。
        for row in rows:
            if row["image_id"] in crops and row["status"] not in ACTIVE and not retry_decode(row):
                path = (doc / row["asset_path"].replace("\\", "/")).resolve()
                if not path.is_relative_to(assets):
                    raise ValueError("crop source outside assets")
                with Image.open(png_input(path, stage, row["image_id"])) as source:
                    for raw in crops[row["image_id"]]:
                        crop_box(raw, source.size)
        updates: List[Tuple[Optional[Path], Path]] = []
        old: Set[Path] = set()
        keep: Set[Path] = set()
        for row in rows:
            # 仅清理旧清单中属于本编号的 A2 产物。其他文件和人工行可能仍在引用它们。
            owned = r"ai_images/" + row["image_id"] + r"(?:(?:_crop[0-9]+)?\.(?:png|jpe?g|webp)|(?:_overview|_r[0-9]+c[0-9]+)\.[A-Za-z0-9]+)"
            for entry in row["ai_inputs"].replace("\\", "/").split(";"):
                if re.fullmatch(owned, entry):
                    old.add(Path(entry))
            image_id = row["image_id"]
            names = process_row(row, doc, assets, stage, limits, image_id in slice_ids, crops.get(image_id, []))
            for name in names:
                updates.append((stage / name, output / name))
            keep.update(Path(p) for p in row["ai_inputs"].replace("\\", "/").split(";") if p)

        # 先写完并关闭两个同目录临时文件，Windows 才能可靠地 os.replace。
        for dest in (tasks, manifest):
            with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="",
                                             dir=doc, delete=False) as stream:
                temp_path = Path(stream.name)
                cleanup.callback(replace_or_remove, None, temp_path)
                if dest == manifest:
                    writer = csv.DictWriter(stream, fieldnames=FIELDS)
                    writer.writeheader()
                    writer.writerows(rows)
                else:
                    stream.write(tasks_markdown(rows))
            updates.append((temp_path, dest))
        updates.extend((None, doc / path) for path in sorted(old - keep))
        publish(updates, stage)
    return rows


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.ArgumentDefaultsHelpFormatter)
    parser.add_argument("--doc-dir", type=Path, required=True, help="A1 工作区")
    parser.add_argument("--max-side", type=int, default=Limits.max_side, help="整图最长边（px），0 保留原分辨率")
    parser.add_argument("--max-kb", type=float, default=Limits.max_kb, help="AI 单图上限（1024 字节/KB）")
    parser.add_argument("--min-px", type=int, default=Limits.min_px, help="小图最长边阈值")
    parser.add_argument("--min-kb", type=float, default=Limits.min_kb, help="小图磁盘体积阈值")
    parser.add_argument("--tile-size", type=int, default=Limits.tile_size, help="原图裁切边长（px）")
    parser.add_argument("--overlap", type=int, default=Limits.overlap, help="相邻切片重叠量（px）")
    parser.add_argument("--slice-ids", action="append", default=[], help="显式网格切片图号，支持逗号列表与重复参数")
    parser.add_argument("--crop", action="append", default=[], help="图号:x0,y0,x1,y1，比例或原图像素，可重复")
    options = vars(parser.parse_args(argv))
    doc_dir = options.pop("doc_dir")
    slice_ids = {ident.strip() for group in options.pop("slice_ids") for ident in group.split(",")}
    crops: Dict[str, List[str]] = {}
    for item in options.pop("crop"):
        ident, sep, raw = item.partition(":")
        if not sep:
            parser.error("expected --crop image_id:x0,y0,x1,y1")
        crops.setdefault(ident.strip(), []).append(raw.strip())
    try:
        rows = process_workspace(doc_dir, Limits(**options), slice_ids, crops)
    except (OSError, ValueError, csv.Error) as exc:
        parser.exit(1, "process_images: %s\n" % exc)
    print(" ".join("%s=%d" % (status, sum(row["status"] == status for row in rows))
                   for status, _ in TASK_GROUPS))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
