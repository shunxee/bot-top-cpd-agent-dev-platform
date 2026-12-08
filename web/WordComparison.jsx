import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api } from './api';
import { Button } from './ui';

GlobalWorkerOptions.workerSrc = pdfWorker;

function PdfPage({ document, number, scrollRoot }) {
  const element = useRef(null);
  const canvas = useRef(null);
  const [ratio, setRatio] = useState(1 / Math.sqrt(2));
  useEffect(() => {
    let task;
    let page;
    let cancelled = false;
    const paint = async () => {
      page = await document.getPage(number);
      if (cancelled) return;
      const viewport = page.getViewport({ scale: 1 });
      setRatio(viewport.width / viewport.height);
      const rendered = page.getViewport({
        scale: Math.min(2, 1000 / viewport.width),
      });
      const target = canvas.current;
      target.width = rendered.width;
      target.height = rendered.height;
      task = page.render({
        canvasContext: target.getContext('2d'),
        viewport: rendered,
      });
      await task.promise;
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          paint().catch(() => {});
        }
      },
      { root: scrollRoot.current, rootMargin: '350px' },
    );
    observer.observe(element.current);
    return () => {
      cancelled = true;
      observer.disconnect();
      task?.cancel();
      page?.cleanup();
    };
  }, [document, number, scrollRoot]);
  return (
    <div ref={element} className="pdf-page" style={{ aspectRatio: ratio }}>
      <canvas ref={canvas} aria-label={'PDF 第 ' + number + ' 页'} />
    </div>
  );
}

export default function WordComparison({
  base,
  digest,
  confirmed,
  busy,
  onConfirm,
}) {
  const left = useRef(null);
  const right = useRef(null);
  const [sync, setSync] = useState(true);
  const [mode, setMode] = useState('render');
  const [pdf, setPdf] = useState(null);
  const [pdfError, setPdfError] = useState('');
  const [content, setContent] = useState(null);
  const [mdError, setMdError] = useState('');
  const pdfUrl = '/api/' + base + '/files/input/source.pdf?preview=1';
  useEffect(() => {
    setPdfError('');
    const loading = getDocument({ url: pdfUrl, isEvalSupported: false });
    let current = true;
    loading.promise
      .then((value) => {
        if (current) setPdf(value);
      })
      .catch((error) => {
        if (current) setPdfError('PDF 无法打开：' + error.message);
      });
    return () => {
      current = false;
      loading.destroy().catch(() => {});
    };
  }, [pdfUrl, digest]);
  useEffect(() => {
    const controller = new AbortController();
    setMdError('');
    api(base + '/files/word/requirements.md?preview=1', {
      signal: controller.signal,
    })
      .then(({ text }) => setContent(text))
      .catch((error) => {
        if (!controller.signal.aborted) setMdError(error.message);
      });
    return () => controller.abort();
  }, [base, digest]);
  useEffect(() => {
    if (!sync) return;
    const panes = [left.current, right.current];
    const scroll = (event) => {
      if (event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      const units =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? event.currentTarget.clientHeight
            : 1;
      const distance = event.deltaY * units;
      for (const pane of event.shiftKey ? [event.currentTarget] : panes)
        pane.scrollTop += distance;
    };
    for (const pane of panes)
      pane.addEventListener('wheel', scroll, { passive: false });
    return () => {
      for (const pane of panes) pane.removeEventListener('wheel', scroll);
    };
  }, [sync]);

  return (
    <section className="flow-section word-review">
      <div className="review-toolbar">
        <div>
          <h2>核对原文与 Markdown</h2>
          <p>
            滚轮同步移动相同距离。按住 Shift
            可单栏微调，也可拖动任一栏的滚动条。
          </p>
        </div>
        <label className="check-field">
          <input
            type="checkbox"
            checked={sync}
            onChange={(event) => setSync(event.target.checked)}
          />
          同步滚动
        </label>
      </div>
      <div className="review-panes">
        <div>
          <div className="review-pane-title">
            <strong>Word 原文 · PDF</strong>
            <a
              className="button secondary"
              href={'/api/' + base + '/files/input/source.pdf'}
              download
            >
              下载 PDF
            </a>
          </div>
          <div
            ref={left}
            tabIndex={0}
            className="review-scroll pdf-scroll"
            aria-label="原文 PDF"
          >
            {pdfError ? (
              <p role="alert">{pdfError}</p>
            ) : pdf ? (
              Array.from({ length: pdf.numPages }, (_, index) => (
                <PdfPage
                  key={index}
                  document={pdf}
                  number={index + 1}
                  scrollRoot={left}
                />
              ))
            ) : (
              <p>正在加载 PDF…</p>
            )}
          </div>
        </div>
        <div>
          <div className="review-pane-title">
            <strong>生成的 Markdown</strong>
            <div className="review-mode" aria-label="Markdown 显示方式">
              <button
                aria-pressed={mode === 'render'}
                onClick={() => setMode('render')}
              >
                渲染
              </button>
              <button
                aria-pressed={mode === 'raw'}
                onClick={() => setMode('raw')}
              >
                Raw
              </button>
            </div>
          </div>
          <div
            ref={right}
            tabIndex={0}
            className="review-scroll markdown-review"
            aria-label="生成的 Markdown"
          >
            {mdError ? (
              <p role="alert">{mdError}</p>
            ) : content === null ? (
              <p>正在加载 Markdown…</p>
            ) : mode === 'raw' ? (
              <pre>{content}</pre>
            ) : (
              <Markdown
                remarkPlugins={[remarkGfm]}
                skipHtml
                components={{
                  img: ({ alt }) => <span>{alt || '图片见节点产物'}</span>,
                  a: ({ children }) => <span>{children}</span>,
                }}
              >
                {content}
              </Markdown>
            )}
          </div>
        </div>
      </div>
      {confirmed ? (
        <p className="review-confirmed">
          已确认比对。这份 Markdown 和下方备注将传给 CPD 自动开发节点。
          {confirmed.notes ? ' 备注：' + confirmed.notes : ''}
        </p>
      ) : (
        <form
          className="form review-submit"
          onSubmit={(event) => {
            event.preventDefault();
            onConfirm(new FormData(event.currentTarget).get('notes'));
          }}
        >
          <label className="field">
            比对备注（可选）
            <textarea name="notes" rows={3} maxLength={4000} />
          </label>
          <div>
            <Button
              kind="primary"
              disabled={busy || !pdf || content === null || Boolean(mdError)}
            >
              确认比对并交给 CPD 开发
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
