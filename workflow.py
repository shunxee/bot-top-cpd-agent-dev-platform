"""Persistent CPD workflow inputs, artifacts and checked delivery."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
import tempfile
import zipfile
from io import BytesIO
from xml.etree import ElementTree as ET

STAGES = ("word", "develop", "release")
WD2MD = "wd2md"
DEFAULT_SKILLS = (WD2MD, "cpd-development", "package-deployment")
BUILTIN_SKILLS = DEFAULT_SKILLS + ("sdfs2-to-markdown",)
MAX_ZIP = 64 * 1024 * 1024
SAFE_NAME = re.compile(r"[a-z0-9][a-z0-9-]{0,79}")
IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
               ".webp": "image/webp", ".gif": "image/gif"}
TEXT_TYPES = {".md", ".txt", ".puml", ".uml", ".mmd", ".log", ".json", ".csv"}


class WorkflowError(ValueError):
    pass


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(str(temp), str(path))


def load(path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else default


def zip_entries(archive):
    entries = archive.infolist()
    if len(entries) > 500 or sum(item.file_size for item in entries) > MAX_ZIP:
        raise WorkflowError("压缩包解压后须小于 64 MiB，最多 500 项")
    seen = set()
    for item in entries:
        raw = item.filename
        name = PurePosixPath(raw)
        kind = stat.S_IFMT(item.external_attr >> 16)
        if (name.is_absolute() or not name.parts or ".." in name.parts or "\\" in raw
                or ":" in raw or any(ord(char) < 32 for char in raw)
                or kind not in (0, stat.S_IFREG, stat.S_IFDIR) or name in seen):
            raise WorkflowError("压缩包含不安全或重复的文件路径")
        seen.add(name)
        if not item.is_dir():
            yield item, name


def skill_title(content, fallback):
    match = re.search(r"^description:\s*(.+)$", content, re.M)
    return match.group(1).strip()[:240] if match else fallback


def install_skill(data, directory):
    directory.mkdir(parents=True, exist_ok=True)
    try:
        with zipfile.ZipFile(BytesIO(data)) as archive:
            entries = list(zip_entries(archive))
            manifests = [(item, path) for item, path in entries if path.name == "SKILL.md"]
            if len(manifests) != 1:
                raise WorkflowError("ZIP 须包含且仅包含一个 SKILL.md")
            manifest, path = manifests[0]
            metadata = archive.read(manifest).decode("utf-8").split("---", 2)
            match = re.search(r"^name:\s*([a-z0-9][a-z0-9-]{0,79})\s*$", metadata[1], re.M) if len(metadata) == 3 and not metadata[0].strip() else None
            if not match:
                raise WorkflowError("SKILL.md 的 YAML 头须提供有效的 name")
            name = match.group(1)
            target = directory / name
            if target.exists() or name in BUILTIN_SKILLS:
                raise WorkflowError("技能名称已存在，请使用不同的 name")
            with tempfile.TemporaryDirectory(dir=str(directory)) as staging:
                extracted = Path(staging) / name
                extracted.mkdir()
                for item, entry in entries:
                    if entry.parts[:len(path.parent.parts)] != path.parent.parts:
                        continue
                    destination = extracted.joinpath(*entry.parts[len(path.parent.parts):])
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    destination.write_bytes(archive.read(item))
                os.rename(str(extracted), str(target))
            return name
    except (zipfile.BadZipFile, UnicodeError, RuntimeError, NotImplementedError):
        raise WorkflowError("无法读取技能 ZIP 或 SKILL.md")


def skill_catalog(builtin, uploaded):
    results = []
    for directory, origin in ((builtin, "builtin"), (uploaded, "uploaded")):
        for manifest in sorted(directory.glob("*/SKILL.md")):
            content = manifest.read_text(encoding="utf-8")
            results.append(dict(name=manifest.parent.name, origin=origin,
                                description=skill_title(content, manifest.parent.name)))
    return results


def import_word(data, folder):
    try:
        with zipfile.ZipFile(BytesIO(data)) as archive:
            entries = {str(path): item for item, path in zip_entries(archive)}
            if "word/document.xml" not in entries:
                raise WorkflowError("请上传 Word .docx 文档")
            xml = archive.read(entries["word/document.xml"])
            if len(xml) > 8 * 1024 * 1024 or b"\0" in xml or re.search(br"<!\s*(DOCTYPE|ENTITY)", xml, re.I):
                raise WorkflowError("Word XML 过大或包含不支持的声明")
            document = ET.fromstring(xml)
            namespace = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
            drawing_text = "{http://schemas.openxmlformats.org/drawingml/2006/main}t"
            text = "\n".join("".join(child.text or "" for child in paragraph.iter()
                                     if child.tag in (namespace + "t", drawing_text))
                             for paragraph in document.iter(namespace + "p"))
            folder.mkdir(parents=True, exist_ok=True)
            (folder / "source.docx").write_bytes(data)
            (folder / "source.txt").write_text(text, encoding="utf-8")
            for index, (name, item) in enumerate(entries.items(), 1):
                suffix = Path(name).suffix.lower()
                if name.startswith("word/media/") and suffix in IMAGE_TYPES:
                    (folder / ("source-diagram-{}{}".format(index, suffix))).write_bytes(archive.read(item))
    except (zipfile.BadZipFile, ET.ParseError, RuntimeError, NotImplementedError):
        raise WorkflowError("无法解析 Word 文档")


def git(cwd, *args, **kwargs):
    return subprocess.check_output(["git", "-C", str(cwd)] + list(args),
                                   stderr=subprocess.STDOUT, timeout=kwargs.get("timeout", 90))


def head(cwd):
    return git(cwd, "rev-parse", "HEAD").decode().strip()


def code_snapshot(cwd, baseline):
    if head(cwd) != baseline:
        raise WorkflowError("CPD 仓库 HEAD 已变化，请新建工作流")
    patch = git(cwd, "diff", "--binary", baseline, "--")
    tracked = git(cwd, "diff", "--name-only", "-z", baseline, "--")
    untracked = git(cwd, "ls-files", "--others", "--exclude-standard", "-z")
    names = sorted(set(filter(None, (tracked + untracked).split(b"\0"))))
    files = []
    hasher = hashlib.sha256(patch)
    total = len(patch)
    for raw in names:
        name = os.fsdecode(raw)
        file = cwd / name
        if file.is_symlink() or (file.exists() and cwd not in file.resolve().parents):
            raise WorkflowError("交付文件包含符号链接或不在项目目录内")
        if file.is_file():
            if file.stat().st_size + total > MAX_ZIP:
                raise WorkflowError("代码交付包超过 64 MiB")
            data = file.read_bytes()
            total += len(data)
        elif not file.exists():
            data = None
        else:
            raise WorkflowError("变更包含无法直接交付的目录或特殊文件")
        hasher.update(len(raw).to_bytes(8, "big") + raw)
        hasher.update(b"-" if data is None else b"+" + hashlib.sha256(data).digest())
        files.append((name, data))
    if not files:
        raise WorkflowError("没有可交付的 CPD 文件变更")
    return hasher.hexdigest(), patch, files


def export_code(target, patch, files):
    with zipfile.ZipFile(str(target), "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("tracked-changes.patch", patch)
        archive.writestr("deleted-files.json", json.dumps([name for name, data in files if data is None], ensure_ascii=False))
        for name, data in files:
            if data is not None:
                archive.writestr("files/" + name, data)


def validated_commands(commands, minimum=1):
    if not isinstance(commands, list) or not minimum <= len(commands) <= 20:
        raise WorkflowError("流水线阶段的命令数量无效")
    for args in commands:
        if (not isinstance(args, list) or not 1 <= len(args) <= 100 or
                any(not isinstance(arg, str) or not arg or "\x00" in arg or len(arg) > 4096 for arg in args)):
            raise WorkflowError("流水线命令须为 argv 字符串数组")
    return commands


def validated_pipeline(value):
    if not isinstance(value, dict) or set(value) != {"package", "deploy", "it"}:
        raise WorkflowError("流水线 JSON 须包含 package、deploy、it 三组命令")
    for commands in value.values():
        validated_commands(commands)
    return value


def questions(path):
    data = load(path, [])
    if not isinstance(data, list) or len(data) > 20:
        raise WorkflowError("Agent 的 questions.json 须为最多 20 条问题的数组")
    for item in data:
        if (not isinstance(item, dict) or not isinstance(item.get("question"), str)
                or not 1 <= len(item["question"]) <= 1000
                or not isinstance(item.get("options", []), list)
                or len(item.get("options", [])) > 10
                or any(not isinstance(o, str) or not 1 <= len(o) <= 300 for o in item.get("options", []))):
            raise WorkflowError("Agent 生成了无效的澄清问题")
    return data


def artifacts(folder):
    if not folder.is_dir():
        return []
    return [f.name for f in sorted(folder.iterdir()) if f.is_file() and not f.is_symlink()
            and not f.name.startswith(".") and f.name != "questions.json"]


def reset_stage(folder):
    if folder.exists():
        shutil.rmtree(str(folder))
    folder.mkdir(parents=True)
