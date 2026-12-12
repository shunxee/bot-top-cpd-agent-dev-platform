"""Run WD2MD with bundled OpenCode and a deterministic local model fixture."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from zipfile import ZipFile

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class ModelFixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert "max_tokens" not in body and "max_completion_tokens" not in body
        content = [part for message in body["messages"] if message["role"] == "user"
                   for part in (message["content"] if isinstance(message["content"], list)
                                else [{"type": "text", "text": message["content"]}])]
        prompt = "\n".join(part["text"] for part in content if part["type"] == "text")
        image = any(part["type"] == "image_url" for part in content)
        calls = self.server.calls
        if "只填一个英文分类" in prompt:
            calls.append("分类")
            assert image
            reply = {"replacement": "dense"}
        elif "当前切片原图范围" in prompt:
            calls.append("改道")
            assert image
            reply = {"replacement": "TYPE_MISMATCH: seq", "question": "检测到时序图"}
        elif "当前片段" in prompt:
            assert image
            assert body.get("reasoning_effort") == "low", sorted(body)
            assert "对应原图 Y=" not in prompt
            if "当前片段 2/3，" in prompt:
                calls.append("分段无最终答复")
                reply = ""
            else:
                calls.append("子片" if "· 子片" in prompt else "分段")
                reply = {"header": "A x=100, B x=300", "messages": [
                    {"from": "A", "to": "B", "arrow": "实线→", "message": "查询状态"},
                    {"from": "B", "to": "A", "arrow": "虚线←", "message": ""},
                    {"marker": "loop", "condition": "仍有数据"},
                ]}
        elif "按从上到下的分段记录" in prompt:
            calls.append("组装")
            assert not image
            assert all(text in prompt for text in ("A x=100, B x=300", "虚线←", "仍有数据"))
            if calls.count("组装") <= 2:
                reply = "模拟模型漏掉最终 JSON"
            else:
                reply = {"replacement": "@startuml\nparticipant A\nparticipant B\nA -> B: 查询状态\n@enduml"}
        else:
            self.send_error(400, "unexpected fixture prompt")
            return
        text = json.dumps(reply, ensure_ascii=False) if isinstance(reply, dict) else reply
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        for delta, finish in (({"role": "assistant", "content": text}, None), ({}, "stop")):
            event = {"id": "wd2md-smoke", "object": "chat.completion.chunk", "created": 0,
                     "model": "GLM5.3-Flash", "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}
            self.wfile.write(("data: " + json.dumps(event) + "\n\n").encode())
        self.wfile.write(b"data: [DONE]\n\n")


def view_after_run(workflow, profile):
    worker = workflow.worker
    if worker:
        worker.join(timeout=90)
    assert not workflow.worker, "workflow did not stop within 90 seconds"
    return workflow.view(profile)


def run(root, upstream):
    os.environ["CPD_DATA_DIR"] = str(root / "data")
    import server
    from workflow import WorkflowError
    server.DATA.mkdir()
    with server.db() as connection:
        connection.execute("CREATE TABLE hidden_skills (name TEXT PRIMARY KEY)")

    server.config = lambda: dict(id="starmind", model="GLM5.3-Flash", authMode="none",
                                 baseURL=f"http://127.0.0.1:{upstream.server_port}/v1")
    workflow = server.WORKFLOW
    profile = dict(id=1, upper={"local": True}, cpdPath=str(root), testPath=str(root))
    text_profile = {**profile, "id": 2}
    (root / "text.md").write_text("# Text only\n\nNo figures in this document.\n", encoding="utf-8")
    subprocess.run(["pandoc", "text.md", "-o", "text.docx"], cwd=root, check=True)
    workflow.upload(text_profile, (root / "text.docx").read_bytes())
    workflow.start(text_profile, "word")
    view = view_after_run(workflow, text_profile)
    assert view["stages"]["word"]["status"] == "done" and not upstream.calls, view
    print("PASS text-only docx skips triage and model calls", flush=True)

    image = Image.new("RGB", (460, 2600), "white")
    draw = ImageDraw.Draw(image)
    draw.line((100, 65, 100, 2550), fill="black", width=3)
    draw.line((300, 65, 300, 2550), fill="black", width=3)
    for y in range(130, 2400, 130):
        draw.line((100, y, 300, y), fill="navy", width=3)
        draw.polygon([(300, y), (288, y - 6), (288, y + 6)], fill="navy")
    image.save(root / "sequence.png")
    (root / "fixture.md").write_text("# Fixture\n\nThe source text is retained.\n\n![Figure 1](sequence.png)\n", encoding="utf-8")
    subprocess.run(["pandoc", "fixture.md", "-o", "fixture.docx"], cwd=root, check=True)
    workflow.upload(profile, (root / "fixture.docx").read_bytes())
    workflow.start(profile, "word")
    view = view_after_run(workflow, profile)
    assert [row["id"] for row in view["stages"]["word"].get("triageImages", [])] == ["F001"], view
    assert not upstream.calls, upstream.calls
    print("PASS docx extraction and triage pause without model calls", flush=True)

    workflow.start(profile, "word", triage={"F001": "dense"})
    view = view_after_run(workflow, profile)
    word = view["stages"]["word"]
    assert word["status"] == "pending_images" and word["pendingFigureIds"] == ["F001"], word
    assert "组装时序图" in word["figureFailures"]["F001"], word
    assert upstream.calls[:2] == ["改道", "分段"], upstream.calls
    assert upstream.calls.count("组装") == 2, upstream.calls
    assert upstream.calls.count("分段无最终答复") == 1 and upstream.calls.count("子片") == 2, upstream.calls
    _, folder, _ = workflow.location(profile)
    if not word["pdfReady"]:
        # Exercise the upload path with a synthetic review PDF when LibreOffice is absent.
        image.save(root / "fixture.pdf")
        workflow.upload_pdf(profile, (root / "fixture.pdf").read_bytes())
    try:
        workflow.review(profile, "")
    except WorkflowError as error:
        assert "待补" in str(error), str(error)
    else:
        raise AssertionError("allowed an unconverted figure through review")
    print("PASS dense-to-sequence routing, malformed reply retry, and pending completion gate", flush=True)

    run_id = view["runId"]
    before_retry = len(upstream.calls)
    workflow.start_figure_retry(profile, {"run": run_id, "imageId": "F001"})
    view = view_after_run(workflow, profile)
    issue = view["revisionIssues"][0]
    assert issue["status"] == "draft", issue
    assert all("分段" not in call and call != "子片" for call in upstream.calls[before_retry:]), upstream.calls
    workflow.edit_revision(profile, "accept", {"run": run_id, "id": issue["id"]})
    workflow.merge_revisions(profile, {"run": run_id})
    workflow.review(profile, "")
    _, folder, state = workflow.location(profile)
    assert state["wordReview"] and state["stages"]["word"]["status"] == "done", state
    assert state["stages"]["word"]["imageRoutes"]["F001"] == "seq", state
    bundle = workflow.artifact(folder, state, "word", "wd2md-delivery.zip")
    with ZipFile(bundle) as archive:
        document = archive.read("document.md")
        assert b"[PENDING" not in document and b"The source text is retained." in document
        assert b"A -> B" in archive.read("diagrams/F001.puml")
        assert archive.read("assets/F001.png")
    assert document == (folder / "word" / "reviewed-requirements.md").read_bytes()
    print("PASS original-image retry, merge, delivery ZIP and confirmed handoff")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="cpd-wd2md-check-") as scratch:
        with ThreadingHTTPServer(("127.0.0.1", 0), ModelFixture) as upstream:
            upstream.calls = []
            Thread(target=upstream.serve_forever, daemon=True).start()
            try:
                run(Path(scratch), upstream)
            finally:
                upstream.shutdown()
