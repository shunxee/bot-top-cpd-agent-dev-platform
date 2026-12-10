import { useEffect, useMemo, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api, assetUrl } from './api';
import { Button, Modal, Switch } from './ui';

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
    <div ref={element} className="pdf-page" data-page={number} style={{ aspectRatio: ratio }}>
      <canvas ref={canvas} aria-label={'PDF 第 ' + number + ' 页'} />
    </div>
  );
}

const IMAGE_ROUTE_LABELS = { ui: '界面规约', seq: '时序图', fast: '普通技术图', dense: '复杂图', skip: '装饰图' };

const REVISION_LABELS = {
  pending: '待生成',
  question: '需要补充',
  error: '生成失败',
  draft: '待确认',
  approved: '已认可 · 待合并',
  accepted: '已合并',
  rejected: '已驳回',
  stale: '位置已变化',
};

function RevisionDiff({ before, after }) {
  let start = 0;
  let end = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  while (end < before.length - start && end < after.length - start &&
    before[before.length - end - 1] === after[after.length - end - 1]) end++;
  return (
    <div className="revision-diff">
      {[[before, '原版本'], [after, '修订稿']].map(([text, label]) => (
        <div key={label}>
          <strong>{label}</strong>
          <pre>{text.slice(0, start)}<mark>{text.slice(start, text.length - end)}</mark>{text.slice(text.length - end)}</pre>
        </div>
      ))}
    </div>
  );
}

function readEvidence(file) {
  if (!file?.size) return Promise.resolve(null);
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 1024 * 1024)
    return Promise.reject(new Error('请上传不超过 1 MiB 的 PNG 或 JPEG'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('无法读取截图'));
    reader.readAsDataURL(file);
  });
}

function RevisionEditor({ target, busy, close, submit }) {
  const [error, setError] = useState('');
  const edit = Boolean(target.id);
  return (
    <Modal title={edit ? '补充修改说明' : '提出修改'} close={close}>
      <form className="form" onSubmit={async (event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const page = fields.get('page');
        try {
          setError('');
          const evidence = await readEvidence(fields.get('evidence'));
          const payload = { feedback: fields.get('feedback'), page: page ? Number(page) : null, evidence };
          const { kind, name, start, before } = target;
          const ok = await submit(edit ? 'update' : 'add', edit
            ? { ...payload, id: target.id } : { ...payload, kind, name, start, before });
          if (ok) close();
        } catch (failure) {
          setError(failure.message);
        }
      }}>
        {target.name ? <strong>{target.name}</strong> : <pre className="revision-excerpt">{target.before}</pre>}
        {target.original ? <img className="revision-original" src={target.original} alt="对应原图" /> : null}
        {target.message ? <p role="status">{target.message}</p> : null}
        <label className="field">
          修改说明
          <textarea name="feedback" required rows={4} maxLength={4000}
            defaultValue={target.feedback || ''}
            placeholder={target.kind === 'uml' ? '例如：超时分支应返回等待状态。' : '指出哪里有问题，或直接贴出正确内容。'} />
        </label>
        <label className="field">
          原文 PDF 页码（可选）
          <input name="page" type="number" min="1" max="10000" defaultValue={target.page || ''} />
        </label>
        <label className="field">
          补充截图（可选，PNG 或 JPEG，最多 1 MiB）
          <input name="evidence" type="file" accept="image/png,image/jpeg" />
        </label>
        {error ? <p role="alert">{error}</p> : null}
        <div className="flow-actions"><Button kind="primary" disabled={busy}>保存到待修订清单</Button></div>
      </form>
    </Modal>
  );
}

function RevisionList({ issues, base, runId, busy, revising, progress, confirmed, submit, edit, showPage }) {
  const [opened, setOpened] = useState(null);
  const [starting, setStarting] = useState(false);
  const pending = issues.some((issue) => issue.status === 'pending');
  const approvedCount = issues.filter((issue) => issue.status === 'approved').length;
  const canMerge = approvedCount > 0 && issues.every(({ status }) =>
    status === 'approved' || status === 'accepted' || status === 'rejected',
  );
  return (
    <section className="revision-list" aria-labelledby="revision-list-title">
      <div className="review-toolbar">
        <h3 id="revision-list-title">待修订清单</h3>
        {!confirmed ? (
          <Button kind="primary" disabled={busy || starting || !pending} onClick={async () => {
            setStarting(true);
            try { await submit('generate', {}); } finally { setStarting(false); }
          }}>
            {starting ? '正在启动…' : revising ? 'Agent 正在生成修订稿…' : '生成修订稿'}
          </Button>
        ) : null}
      </div>
      {revising && progress ? (
        <div className="revision-progress">
          <p role="status">{progress.current ? '正在处理 ' + progress.current + ' · ' : '正在准备修订 · '}
            已处理 {progress.completed} / {progress.total} 项</p>
          {progress.phase ? <p>{progress.phase} {progress.detail}</p> : null}
          <progress aria-label="修订进度" value={progress.completed} max={progress.total} />
        </div>
      ) : null}
      {!issues.length ? <p>在段落、表格或 UML 图号旁发起修订，完成后再确认比对。</p> : null}
      {issues.map((issue) => {
        const { id, status, kind, before, after, feedback, message, page } = issue;
        const resolved = status === 'accepted' || status === 'rejected';
        const image = (variant) => '/api/' + base + '/word/revision-image/' + id + '/' + variant + '?run=' + runId;
        const figures = [
          ['source', '原图', issue.sourceImage],
          ['evidence', '审阅截图', issue.evidence],
          ['before', '原 UML', issue.beforeRendered],
          ['after', '修订 UML', issue.rendered],
        ].filter(([, , visible]) => visible);
        return (
          <article key={id} className="revision-issue">
            <button type="button" className="revision-issue-trigger" aria-expanded={opened === id}
              onClick={() => setOpened(opened === id ? null : id)}>
              <strong>{issue.name || (kind === 'table' ? '表格' : '文本段落')}</strong>
              <span>{feedback}</span><small>{REVISION_LABELS[status]}</small>
            </button>
            {opened === id ? (
              <div className="revision-issue-detail">
                {page ? <Button onClick={() => showPage(page)}>查看原文第 {page} 页</Button> : null}
                {issue.imageRoute ? <p>使用 {IMAGE_ROUTE_LABELS[issue.imageRoute]}修订规范</p> : null}
                {status === 'error' && issue.retryPhase ? <p>停止于：{issue.retryPhase}</p> : null}
                {message ? <p role="status">{message}</p> : null}
                {figures.length ? <div className="revision-figures">
                  {figures.map(([variant, label]) => <figure key={variant}>
                    <a href={image(variant)} target="_blank" rel="noreferrer"><img src={image(variant)} alt={label} /></a>
                    <figcaption>{label}</figcaption>
                  </figure>)}
                </div> : null}
                {kind === 'uml' && after && !issue.rendered ? (
                  <p>已检查 PlantUML 源码结构。部署机安装 PlantUML 后可查看渲染比对。</p>
                ) : null}
                {after ? <RevisionDiff before={before} after={after} /> : <pre className="revision-excerpt">{before}</pre>}
                {!resolved && !confirmed ? (
                  <div className="flow-actions">
                    {status === 'draft' ? <Button kind="primary" disabled={busy}
                      onClick={() => submit('accept', { id })}>认可修订</Button> : null}
                    {status === 'approved' ? <Button disabled={busy}
                      onClick={() => submit('unapprove', { id })}>取消认可</Button> : null}
                    {status !== 'stale' && kind !== 'figure' ? <Button disabled={busy} onClick={() => edit(issue)}>补充说明</Button> : null}
                    <Button disabled={busy} onClick={() => submit('reject', { id })}>驳回</Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </article>
        );
      })}
      {!confirmed ? (
        <div className="revision-merge-actions">
          {approvedCount > 0 ? <p>{canMerge ? '已认可 ' + approvedCount + ' 项，合并后将更新 Markdown。' : '请先认可或驳回其余修订。'}</p> : null}
          <Button kind="primary" disabled={busy || !canMerge}
            onClick={() => submit('merge', {})}>合并修改至 MD</Button>
        </div>
      ) : null}
    </section>
  );
}

export default function WordComparison({
  base,
  digest,
  pdfReady,
  pendingFigureIds,
  figureFailures,
  revision,
  issues,
  umlFiles,
  sourceImages,
  revising,
  revisionProgress,
  revisionActivity,
  onRevision,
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
  const [markdown, setMarkdown] = useState(null);
  const version = digest + '/' + (revision || 'initial');
  const content = markdown?.version === version ? markdown.text : null;
  const [mdError, setMdError] = useState('');
  const [target, setTarget] = useState(null);
  const components = useMemo(() => {
    const annotate = (Tag, kind) => ({ node, children }) => {
      const { start, end } = node.position || {};
      const before = start && end ? content.slice(start.offset, end.offset) : '';
      const canRevise = !confirmed && before && !before.startsWith('![') && !before.startsWith('[PENDING:') && !before.includes('](./diagrams/');
      return (
        <div className="revision-block">
          <Tag>{children}</Tag>
          {canRevise ? <button type="button" className="revision-link" onClick={() => setTarget({
            before, start: new TextEncoder().encode(content.slice(0, start.offset)).length, kind,
          })}>提出修改</button> : null}
        </div>
      );
    };
    return {
      p: annotate('p', 'text'),
      table: annotate('table', 'table'),
      blockquote: ({ node, children }) => {
        const source = content.slice(node.position?.start.offset, node.position?.end.offset);
        const imageId = /^>\s*\[PENDING: (F[0-9]+)\b/.exec(source)?.[1];
        if (!imageId) return <blockquote>{children}</blockquote>;
        const retry = issues.find(({ kind, imageId: id, status }) =>
          kind === 'figure' && id === imageId && status !== 'rejected' && status !== 'accepted');
        const ready = retry?.status === 'draft' || retry?.status === 'approved';
        const current = revising && revisionProgress?.current === imageId;
        return (
          <div className="figure-retry">
            <blockquote>{children}</blockquote>
            {!confirmed ? (
              <div className="figure-retry-actions">
                <Button type="button" disabled={busy || ready}
                  onClick={() => onRevision('retry-figure', { imageId })}>
                  {current ? '正在重试…' : ready ? '已生成重试稿' : '重试此图'}
                </Button>
                {current && revisionProgress?.phase ? (
                  <span role="status">{revisionProgress.phase} {revisionProgress.detail}</span>
                ) : null}
                {retry?.status === 'error' ? <span role="status">停止于：{retry.retryPhase || '启动任务'}</span> : null}
                {!retry && figureFailures?.[imageId] ? <span>{figureFailures[imageId]}</span> : null}
                {ready ? <button type="button" className="revision-link" onClick={() => document.getElementById('revision-list-title')?.scrollIntoView({ block: 'nearest' })}>查看文档修订</button> : null}
              </div>
            ) : null}
          </div>
        );
      },
      img: ({ alt }) => <span>{alt || '图片见节点产物'}</span>,
      a: ({ children }) => <span>{children}</span>,
    };
  }, [confirmed, content, issues, busy, revising, revisionProgress, onRevision, figureFailures]);
  const unresolved = issues.some(({ status }) => status !== 'accepted' && status !== 'rejected');
  const pdfUrl = assetUrl(base + '/files/input/source.pdf?preview=1');
  useEffect(() => {
    setPdf(null);
    setPdfError('');
    if (!pdfReady) return;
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
  }, [pdfUrl, digest, pdfReady]);
  useEffect(() => {
    const controller = new AbortController();
    setMdError('');
    api(base + '/files/word/requirements.md?preview=1', {
      signal: controller.signal,
    })
      .then(({ text }) => {
      if (!controller.signal.aborted) setMarkdown({ version, text });
    })
      .catch((error) => {
        if (!controller.signal.aborted) setMdError(error.message);
      });
    return () => controller.abort();
  }, [base, version]);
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
    <>
      <section className="flow-section word-review">
        <div className="review-toolbar">
          <div>
            <h2>核对原文与 Markdown</h2>
            <p>
              滚轮同步移动相同距离。按住 Shift
              可单栏微调，也可拖动任一栏的滚动条。
            </p>
          </div>
          <Switch checked={sync} onCheckedChange={setSync}>同步滚动</Switch>
        </div>
        {pendingFigureIds.length ? (
          <p className="review-pending-images" role="status">
            待补图 · {pendingFigureIds.join('、')}。请重试对应图片并合并后，再确认文稿。
          </p>
        ) : null}
        <div className="review-panes">
          <div>
            <div className="review-pane-title">
              <strong>Word 原文 · PDF</strong>
              {pdfReady ? <a className="button secondary"
                href={assetUrl(base + '/files/input/source.pdf')} download>下载 PDF</a> : null}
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
                <p>{pdfReady ? '正在加载 PDF…' : '上传原文 PDF 后可开始比对。'}</p>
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
                  components={components}
                >
                  {content}
                </Markdown>
              )}
            </div>
          </div>
        </div>
        {confirmed ? (
          <p className="review-confirmed">
            文稿已确认，将传给 CPD 自动开发节点。
          </p>
        ) : (
          <div className="review-submit">
            <Button type="button" kind="primary" onClick={onConfirm}
              disabled={busy || unresolved || pendingFigureIds.length > 0 || !pdf || content === null || Boolean(mdError)}>
              确认文稿无误
            </Button>
          </div>
        )}
      </section>
      <section className="flow-section word-revisions" aria-labelledby="word-revisions-title">
        <h2 id="word-revisions-title">文档修订</h2>
        {!confirmed && umlFiles.length ? (
          <div className="revision-uml">
            <strong>按图号修订 UML</strong>
            {umlFiles.map((name) => {
              const id = name.slice(0, -5);
              const original = sourceImages.find((file) => file.startsWith('wd2md-' + id + '.'));
              return (
                <Button key={name} disabled={busy} onClick={() => setTarget({
                  kind: 'uml', name,
                  original: original ? '/api/' + base + '/files/word/' + encodeURIComponent(original) + '?preview=1' : null,
                })}>修订 {id}</Button>
              );
            })}
          </div>
        ) : null}
        <RevisionList issues={issues} base={base} runId={digest} busy={busy}
          revising={revising} progress={revisionProgress} confirmed={confirmed} submit={onRevision} edit={setTarget}
          showPage={(page) => {
            const pane = left.current;
            const element = pane.querySelector('[data-page="' + page + '"]');
            if (element) {
              pane.scrollTop += element.getBoundingClientRect().top - pane.getBoundingClientRect().top;
              pane.scrollIntoView({ block: 'nearest' });
              pane.focus({ preventScroll: true });
            }
          }} />
        {revising || issues.some(({ status }) => status !== 'pending') ? (
          <details className="revision-activity" open={revising || undefined}>
            <summary>查看修订执行日志</summary>
            {revisionActivity}
          </details>
        ) : null}
      </section>
      {target ? <RevisionEditor target={target} busy={busy} close={() => setTarget(null)} submit={onRevision} /> : null}
    </>
  );
}
