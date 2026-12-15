import { Dropdown } from './Dropdown';
import {
  lazy,
  memo,
  Suspense,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  Braces,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileText,
  FileSearch,
  Images,
  ListChecks,
  GitBranch,
  GitMerge,
  Layers3,
  Play,
  Rocket,
  Square,
  ZoomIn,
  Terminal,
  Upload,
  Workflow as WorkflowIcon,
} from 'lucide-react';
import { api, assetUrl } from './api';
import { SkillCards } from './dashboard';
import {
  Button,
  ConfirmButton,
  DeleteButton,
  Field,
  Heading,
  Modal,
  Pager,
  PipelineDetail,
  Tab,
  Tabs,
} from './ui';

const WordComparison = lazy(() => import('./WordComparison'));

export const STAGES = [
  {
    id: 'word',
    index: '01',
    name: 'Word 转 Markdown',
    detail: '上传 SDFS 文档，核对原文、流程图与 UML。',
    icon: FileText,
  },
  {
    id: 'develop',
    index: '02',
    name: 'CPD 开发与验证',
    detail: '编排开发、SW 替换、出包、部署和 IT 测试。',
    icon: Braces,
  },
];

const LABELS = {
  pending: '待开始',
  pending_images: '待补图',
  running: '运行中',
  question: '待澄清',
  done: '已完成',
  failed: '需处理',
};
const IMAGES = /\.(png|jpe?g|gif|webp)$/i;
const TEXT = /\.(md|txt|puml|uml|mmd|log|json|csv)$/i;

export function Home({ navigate }) {
  return (
    <div className="home-page">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-copy">
          <h1 id="home-title">从设计文档到可交付代码<span>。</span></h1>
          <p>
            导入 SDFS 文档，由 Agent 解析需求、修改 CPD
            项目，再按流水线完成出包、部署和集成测试。
          </p>
          <Button kind="primary" onClick={() => navigate('workspace')}>
            打开开发工作台 <ArrowRight size={17} />
          </Button>
        </div>
        <figure className="home-hero-art">
          <img
            src="/cpd-workflow-hero.webp"
            alt="几何积木风格的开发者用笔记本编程，惊喜地看着周围浮现的代码窗口"
            width="1448"
            height="1086"
          />
        </figure>
      </section>
      <section className="home-block" aria-labelledby="home-setup-title">
        <header>
          <h2 id="home-setup-title">第一次使用</h2>
          <p>选定联调环境和模型源，再查看各节点用到的技能。常用设置可以按环境保存。</p>
        </header>
        <div className="home-action-list">
          <button className="home-action" onClick={() => navigate('profiles')}>
            <Layers3 size={21} aria-hidden="true" />
            <span>
              <strong>环境配置</strong>
              <small>配置 CPD 项目、测试目录和上下位机。</small>
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
          <button className="home-action" onClick={() => navigate('skills')}>
            <Braces size={21} aria-hidden="true" />
            <span>
              <strong>技能库</strong>
              <small>查看内置技能，或上传团队使用的技能。</small>
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
          <button className="home-action" onClick={() => navigate('model')}>
            <Layers3 size={21} aria-hidden="true" />
            <span><strong>模型设置</strong><small>配置 ModelGate 或其他兼容模型源，选择可接收图片的模型处理文档图形。</small></span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
          <button className="home-action" onClick={() => navigate('docs')}>
            <FileText size={21} aria-hidden="true" />
            <span><strong>项目文档</strong><small>管理开发和联调时需要参考的项目资料。</small></span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      </section>
      <section className="home-block" aria-labelledby="home-guide-title">
        <header>
          <h2 id="home-guide-title">从需求到交付的三个阶段</h2>
          <p>每个阶段都有独立的工作区，可查看输入、执行过程和产物。</p>
        </header>
        <div className="home-steps">
          {STAGES.map(({ id, index, name, detail }) => (
            <button key={id} className="home-step" onClick={() => navigate(id)}>
              <span className="home-step-number" aria-hidden="true">{index}</span>
              <span><strong>{name}</strong><small>{detail}</small></span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          ))}
          <button className="home-step home-step-run" onClick={() => navigate('workspace')}>
            <WorkflowIcon size={21} aria-hidden="true" />
            <span><strong>一键运行工作流</strong><small>按顺序执行已配置的节点，在需要人工确认时暂停。</small></span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      </section>
      <section className="home-block" aria-labelledby="home-notes-title">
        <header>
          <h2 id="home-notes-title">在关键节点保留人工确认</h2>
          <p>
            转换后，可并排对照 Word 原文 PDF 与生成的 Markdown，检查需求条目、表格和流程图。
            两栏可同步滚动，也能单独微调位置。确认过的 Markdown 会随工作流交给 CPD 开发节点。
          </p>
        </header>
        <div className="home-review">
          <article>
            <ListChecks size={22} aria-hidden="true" />
            <h3>图片分流</h3>
            <p>逐张核对流程图、时序图和界面截图的分类。拿不准的图可以交给 Agent 判断。</p>
          </article>
          <article>
            <FileSearch size={22} aria-hidden="true" />
            <h3>原文与产物比对</h3>
            <p>并排核对原文 PDF 和 Markdown，按需切换渲染与 Raw，再把确认稿传给开发节点。</p>
          </article>
        </div>
      </section>
      <section className="home-block" aria-labelledby="home-results-title">
        <header>
          <h2 id="home-results-title">用同一工作区追踪执行结果</h2>
          <p>
            通过 Agent 的工具调用、执行记录和产物查看进度。
            集成测试通过后，可以下载变更包，或确认后将代码推送到项目仓库。
          </p>
        </header>
        <div className="home-results">
          <article className="home-log-summary">
            <h3><Terminal size={18} aria-hidden="true" /> 执行日志与产物</h3>
            <ul>
              <li>实时查看 Agent 回复和工具调用</li>
              <li>下载完整日志、流程图和转换产物</li>
            </ul>
          </article>
          <article className="home-delivery-summary">
            <h3><GitBranch size={18} aria-hidden="true" /> 测试后交付</h3>
            <p>按保存的流水线出包、部署并运行 IT。通过后，可下载代码变更包或确认推送到 Git 仓库。</p>
          </article>
        </div>
      </section>
    </div>
  );
}

function Status({ status = 'pending' }) {
  return (
    <span className={'flow-status ' + status}>
      {status === 'done' ? <Check size={13} /> : <i />}
      {LABELS[status]}
    </span>
  );
}

function formatAgentLine(line) {
  if (!line.startsWith('{')) return line;
  try {
    const event = JSON.parse(line);
    const part = event.part || {};
    if (event.type === 'text') return part.text || '';
    if (event.type === 'reasoning' && part.text)
      return '推理 · ' + part.text;
    if (event.type === 'step_start') return '› 开始执行步骤';
    if (event.type === 'tool_use') {
      const state = part.state || {};
      return [
        '› ' +
          (part.tool || '工具') +
          (state.title ? ' · ' + state.title : ''),
        state.input
          ? '  参数 ' + JSON.stringify(state.input).slice(0, 700)
          : '',
        typeof state.output === 'string' ? state.output.slice(-3500) : '',
      ]
        .filter(Boolean)
        .join('\n');
    }
    if (event.type === 'error')
      return (
        '执行错误 · ' +
        (event.error?.data?.message ||
          event.error?.name ||
          '请查看执行日志')
      );
    return '';
  } catch {
    return '';
  }
}

const ActivityConsole = memo(function ActivityConsole({ url, running, version, status, onTokens }) {
  const [activity, setActivity] = useState(null);
  const [error, setError] = useState('');
  const screen = useRef(null);
  const cache = useRef(null);
  const key = url + ':' + version;
  const current = activity?.key === key ? activity : null;
  const logs = current?.text || '';
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    if (cache.current?.key !== key) cache.current = { key, revisions: {}, output: {}, lines: new Map() };
    const snapshot = cache.current;
    const read = async () => {
      try {
        const query = new URLSearchParams(snapshot.revisions).toString();
        const data = await api(url + (query ? '?' + query : ''), { signal: controller.signal });
        if (controller.signal.aborted) return;
        const files = Object.keys(data.revisions);
        const changed = files.length !== Object.keys(snapshot.revisions).length ||
          files.some((name) => data.revisions[name] !== snapshot.revisions[name]);
        if (changed) {
          for (const name of files) {
            if (!(name in data)) continue;
            if (name === 'agent.log') {
              const nextLines = new Map();
              snapshot.output[name] = data[name].split('\n').map((line) => {
                const formatted = nextLines.get(line) ?? snapshot.lines.get(line) ?? formatAgentLine(line);
                nextLines.set(line, formatted);
                return formatted;
              }).filter(Boolean).join('\n');
              snapshot.lines = nextLines;
            } else {
              snapshot.output[name] = data[name];
            }
          }
          snapshot.revisions = data.revisions;
          const linesPerFile = Math.floor(180 / Math.max(1, files.length));
          const charsPerFile = Math.floor(24_000 / Math.max(1, files.length));
          let truncated = data.truncated;
          const text = files.map((name) => {
            const output = snapshot.output[name] || '';
            const lines = output.slice(-charsPerFile).split('\n');
            truncated ||= output.length > charsPerFile || lines.length > linesPerFile;
            return lines.slice(-linesPerFile).join('\n');
          }).filter(Boolean).join('\n');
          setActivity({ key, files, text, truncated });
          if ('tokens' in data || !files.includes('agent.log')) onTokens?.(data.tokens ?? null);
        }
        setError('');
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      } finally {
        if (running && !controller.signal.aborted)
          timer = setTimeout(read, document.hidden ? 2500 : 900);
      }
    };
    read();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, running, key, onTokens]);
  useLayoutEffect(() => {
    if (screen.current) screen.current.scrollTop = screen.current.scrollHeight;
  }, [key, logs, error]);
  return (
    <section className="terminal-panel activity-console">
      <div className="terminal-top">
        <div>
          <Terminal size={16} />
          <h2>Agent 执行日志</h2>
        </div>
        <div className="activity-controls">
          {current?.files.map((name) => (
            <a key={name} className="activity-download" href={assetUrl(url + '/' + name)} download>
              <ArrowDownToLine size={14} aria-hidden="true" />
              {name === 'agent.log' ? '下载日志' : '下载流水线日志'}
            </a>
          ))}
          <Status status={status} />
        </div>
      </div>
      {current?.truncated ? <p className="activity-notice">此处显示最新输出，完整记录可下载。</p> : null}
      <pre
        ref={screen}
        aria-label="Agent 执行日志"
        tabIndex={0}
      >
        {error ||
          logs ||
          (running
            ? '正在等待 OpenCode 输出…'
            : '执行节点后，Agent 的回复和工具输出会实时显示在这里。')}
      </pre>
    </section>
  );
});

function TextPreview({ url }) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    const controller = new AbortController();
    api(url + '?preview=1', { signal: controller.signal })
      .then(({ text }) => setState({ text }))
      .catch((error) => {
        if (!controller.signal.aborted) setState({ error: error.message });
      });
    return () => controller.abort();
  }, [url]);
  if (state.loading) return <p className="preview-copy">正在读取…</p>;
  if (state.error) return <p className="preview-copy">{state.error}</p>;
  return <pre className="artifact-preview">{state.text}</pre>;
}

function Artifacts({ base, stage, files, source, intermediateTools }) {
  const [selected, setSelected] = useState(null);
  const [zoom, setZoom] = useState(null);
  const headingId = useId();
  const output = files.filter((name) => !name.endsWith('.log'));
  const images = [
    ...source
      .filter((name) => IMAGES.test(name))
      .map((name) => ['input', name]),
    ...output.filter((name) => IMAGES.test(name)).map((name) => [stage, name]),
  ];
  const entries = [
    ...source
      .filter((name) => name !== 'source.txt' && !IMAGES.test(name))
      .map((name) => ['input', name]),
    ...output.filter((name) => !IMAGES.test(name)).map((name) => [stage, name]),
  ];
  const url = (group, name) =>
    base + '/files/' + group + '/' + encodeURIComponent(name);
  if (!entries.length && !images.length && !intermediateTools)
    return (
      <section className="flow-section">
        <p>暂无可查看的产物。</p>
      </section>
    );
  return (
    <section className="flow-section" aria-labelledby={headingId}>
      <div className="artifacts-toolbar">
        <h2 id={headingId}>产物与比对</h2>
        {intermediateTools}
      </div>
      <div className="artifact-columns">
        <div className="artifact-image-column">
          <h3>图片</h3>
          {images.length ? (
            <div className="artifact-thumbnails">
              {images.map(([group, name]) => {
                const download = assetUrl(url(group, name));
                return (
                  <article className="diagram-card" key={group + '/' + name}>
                    <button type="button" className="diagram-thumbnail" aria-label={'放大 ' + name}
                      onClick={() => setZoom({ name, download })}>
                      <img loading="lazy" src={download + '?preview=1'} alt={name} />
                    </button>
                    <div className="diagram-caption">
                      <strong>{name}</strong>
                      <a className="button secondary" href={download} download aria-label={'下载原图 ' + name}>
                        <ArrowDownToLine size={15} /> 下载原图
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : <p>暂无图片产物。</p>}
        </div>
        <div className="artifact-file-column">
          <h3>文本与其他文件</h3>
          <ul className="artifact-list">
            {entries.map(([group, name]) => (
              <li key={group + name}>
                <FileText size={16} />
                <span>{name}</span>
                {TEXT.test(name) ? (
                  <Button onClick={() => setSelected([group, name])}>查看</Button>
                ) : null}
                <a
                  className="button secondary"
                  href={assetUrl(url(group, name))}
                  download
                >
                  <ArrowDownToLine size={15} />
                  下载
                </a>
              </li>
            ))}
          </ul>
          {!entries.length ? <p>暂无文本或其他文件。</p> : null}
        </div>
      </div>
      {selected ? (
        <Modal wide title={selected[1]} close={() => setSelected(null)}>
          <TextPreview url={url(...selected)} />
          <div className="form-footer">
            <a className="button secondary" href={assetUrl(url(...selected))} download>
              <ArrowDownToLine size={15} /> 下载文件
            </a>
          </div>
        </Modal>
      ) : null}
      {zoom ? (
        <Modal wide title={zoom.name} close={() => setZoom(null)}>
          <div className="diagram-preview">
            <img src={zoom.download + '?preview=1'} alt={zoom.name} />
          </div>
          <div className="form-footer">
            <a className="button secondary" href={zoom.download} download>
              <ArrowDownToLine size={15} />
              下载原图
            </a>
          </div>
        </Modal>
      ) : null}
    </section>
  );
}

function Clarification({ questions, onSubmit, busy }) {
  const id = useId();
  return (
    <form
      className="flow-section form"
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        onSubmit(
          questions.map((_, index) =>
            String(
              values.get('answer-' + index) ||
                values.get('option-' + index) ||
                '',
            ),
          ),
        );
      }}
    >
      <h2>
        <CircleHelp size={19} /> 需要确认的需求
      </h2>
      {questions.map((item, index) => (
        <fieldset key={index}>
          <legend>{item.question}</legend>
          {item.options?.map((option, choice) => (
            <label className="check-field" key={choice}>
              <input type="radio" name={'option-' + index} value={option} />
              {option}
            </label>
          ))}
          <label className="field" htmlFor={id + index}>
            文字回复
            <textarea
              id={id + index}
              name={'answer-' + index}
              rows={2}
              maxLength={4000}
              placeholder="可填写自己的说明"
            />
          </label>
        </fieldset>
      ))}
      <div>
        <Button kind="primary" disabled={busy}>
          提交回答并继续 <ArrowRight size={16} />
        </Button>
      </div>
    </form>
  );
}

function NodeSettings({ node, stage, skills, disabled, save, formId }) {
  const skillItems = skills.map(({ name }) => ({ value: name, text: name }));
  if (node.skill && !skills.some(({ name }) => name === node.skill)) {
    skillItems.push({ value: node.skill, text: node.skill });
  }
  return (
    <form
      id={formId}
      className="flow-section form"
      onSubmit={(event) => {
        event.preventDefault();
        if (disabled) return;
        const fields = new FormData(event.currentTarget);
        const body = {
          skill: stage === 'word' ? 'wd2md' : fields.get('skill'),
          prompt: fields.get('prompt'),
        };
        if (stage === 'release') body.pipeline = fields.get('pipeline');
        save(body, event.nativeEvent.submitter?.value === 'run');
      }}
    >
      <div className="node-settings-heading">
        <h2>{stage === 'word' ? '转换设置' : '节点配置'}</h2>
        <Status status={node.status} />
      </div>
      {node.error ? (
        <p className="error" role="alert">
          {node.error}
        </p>
      ) : null}
      {stage !== 'word' ? (
        <label className="field">
          执行技能
          <Dropdown
            name="skill"
            label="执行技能"
            disabled={disabled}
            defaultValue={node.skill || skills[0]?.name}
            items={skillItems}
          />
        </label>
      ) : (
        <p>上传 Word 后可直接开始转换。只有需要特殊处理时才填写补充说明。</p>
      )}
      <label className="field">
        {stage === 'release' ? '流水线执行计划' : '补充说明（可选）'}
        <textarea
          name="prompt"
          disabled={disabled}
          rows={stage === 'release' ? 4 : 2}
          maxLength={24000}
          required={stage === 'release'}
          defaultValue={node.prompt}
        />
      </label>
      {stage === 'release' ? (
        <label className="field">
          流水线 JSON（每条命令为 argv 数组）
          <textarea
            className="mono-input"
            name="pipeline"
            disabled={disabled}
            rows={9}
            required
            defaultValue={
              node.pipeline ? JSON.stringify(node.pipeline, null, 2) : ''
            }
            placeholder={
              '{\n  "package": [["./package.sh"]],\n  "deploy": [["./deploy.sh"]],\n  "it": [["./run-it.sh"]]\n}'
            }
          />
          <small>
            出包、部署在 CPD 项目目录执行，IT
            在测试项目目录执行。请填写实际命令与目标环境。
          </small>
        </label>
      ) : null}
      <div className="flow-actions">
        <Button disabled={disabled} type="submit" value="save">
          保存配置
        </Button>
      </div>
    </form>
  );
}

function WordPipeline({
  sourceReady,
  node,
  status,
  reviewed,
  triage,
  base,
  upload,
  settings,
  compare,
  complete,
  execution,
}) {
  const [expanded, setExpanded] = useState(null);
  const pendingImages = status === 'pending_images';
  const converted = status === 'done' || pendingImages;
  const files = node.files || [];
  const inspecting = !converted && (!node.wd2md_phase || node.wd2md_phase === 'prepare');
  const waitingForTriage = Boolean(node.triageImages?.length);
  const classifying = Boolean(node.triagePending) || waitingForTriage;
  const inspectionTone = inspecting ? status : 'done';
  const triageTone = classifying ? status : inspecting ? 'pending' : 'done';
  const conversionTone = inspecting || classifying ? 'pending' : status;

  useEffect(() => {
    if (waitingForTriage) setExpanded('triage');
  }, [waitingForTriage]);

  const nodes = [
    {
      key: 'input',
      title: sourceReady ? '替换文档' : '输入文档',
      label: sourceReady ? 'Word 已上传' : '上传 SDFS Word',
      icon: Upload,
      tone: sourceReady ? 'done' : 'ready',
      detail: upload,
    },
    {
      key: 'settings',
      title: '转换设置',
      label: sourceReady ? '补充说明' : '等待文档',
      icon: Play,
      tone: sourceReady ? 'ready' : 'pending',
      detail: settings,
    },
    {
      key: 'inspect',
      title: '文档体检',
      label: inspecting ? (status === 'failed' ? '体检失败' : LABELS[status]) : '已完成',
      icon: FileSearch,
      tone: inspectionTone,
      detail: (
        <section className="flow-section">
          <h3>提取文档内容</h3>
          <p>提取 Word 正文和图片，检查可能遗漏的矢量图、原生形状和嵌入对象。</p>
          {files.includes('stage1-report.md') ? (
            <a className="button secondary" download href={assetUrl(base + '/files/word/stage1-report.md')}>
              下载体检报告
            </a>
          ) : null}
        </section>
      ),
    },
    {
      key: 'triage',
      title: '图片分流',
      label: waitingForTriage ? '待确认' : classifying ? LABELS[status] : inspecting ? '待体检' : '已通过',
      icon: ListChecks,
      tone: triageTone,
      detail: triage || (
        <section className="flow-section">
          <h3>选择图片分类</h3>
          <p>{classifying ? 'Agent 正在处理交给它判断的图片。' : inspecting
            ? '体检提取出图片后，可以逐图选择分类或交给 Agent。'
            : '分流已通过。没有图片时会直接进入图文转换。'}</p>
        </section>
      ),
    },
    {
      key: 'convert',
      title: '图文转换',
      label: LABELS[conversionTone],
      icon: Images,
      tone: conversionTone,
      detail: (
        <section className="flow-section">
          <h3>生成 Markdown 和图形产物</h3>
          <p>按分类转写流程图、时序图和界面规约。复杂图会分片识别节点和连线，平台校验后再组装 Markdown。</p>
          {files.includes('review_report.md') ? (
            <a className="button secondary" download href={assetUrl(base + '/files/word/review_report.md')}>
              下载验收报告
            </a>
          ) : null}
        </section>
      ),
    },
    {
      key: 'compare',
      title: '产物比对',
      label: reviewed ? '已确认' : pendingImages ? '待补图' : converted ? '待比对' : 'PDF 与 Markdown',
      icon: FileText,
      tone: reviewed ? 'done' : pendingImages ? 'pending_images' : converted ? 'ready' : 'pending',
      action: compare,
    },
    {
      key: 'complete',
      title: '完成',
      label: reviewed ? '进入 CPD 自动开发' : pendingImages ? '待补图后继续' : '确认文稿后继续',
      icon: Check,
      tone: reviewed ? 'done' : 'pending',
      action: complete,
      disabled: !reviewed,
    },
  ];
  return <PipelineCard label="Word 转 Markdown Pipeline" nodes={nodes}
    expanded={expanded} setExpanded={setExpanded}>{execution}</PipelineCard>;
}

function PipelineCard({ label, nodes, branches, expanded, setExpanded, children }) {
  return (
    <section className="word-pipeline" aria-label={label}>
      <header className="pipeline-heading">
        <WorkflowIcon size={16} />
        <h2>Pipeline</h2>
      </header>
      <PipelineTrack nodes={nodes} expanded={expanded} setExpanded={setExpanded} />
      {branches ? <div className="development-branches">
        {branches.map(({ key, title, enabled, nodes: steps }) => (
          <section className="development-branch" key={key} data-enabled={enabled} aria-label={title}>
            <h3>{title}<small>{enabled ? '已选' : '未选'}</small></h3>
            <PipelineTrack nodes={steps} expanded={expanded} setExpanded={setExpanded} />
          </section>
        ))}
      </div> : null}
      {children}
    </section>
  );
}

function PipelineTrack({ nodes, expanded, setExpanded }) {
  const id = useId();
  return (
      <ol className="pipeline-track" role="list" style={{ '--step-count': nodes.length }}>
        {nodes.map(
          ({ key, title, label, icon: Icon, tone, action, detail, disabled }, index) => (
            <li
              key={key}
              className="pipeline-stop"
              role="listitem"
              style={{ '--anchor': index }}
              data-tone={tone}
              data-link={
                tone === 'done' || nodes[index + 1]?.tone === 'done' ? nodes[index + 1]?.tone || 'done' : 'pending'
              }
            >
              <button
                type="button"
                className="pipeline-step"
                disabled={disabled}
                aria-expanded={action ? undefined : expanded === key}
                aria-controls={action ? undefined : id + '-' + key}
                onClick={
                  action ||
                  (() =>
                    setExpanded((previous) => (previous === key ? null : key)))
                }
              >
                <span className="pipeline-icon">
                  <Icon size={17} />
                </span>
                <span className="pipeline-step-copy">
                  <strong>{title}</strong>
                  <small>{label}</small>
                </span>
                {action ? (
                  <ArrowRight className="pipeline-chevron" size={15} />
                ) : (
                  <ChevronDown className="pipeline-chevron" size={15} />
                )}
              </button>
              {index < nodes.length - 1 ? (
                <span className="pipeline-line" aria-hidden="true" />
              ) : null}
              {detail ? (
                <PipelineDetail id={id + '-' + key} expanded={expanded === key}>
                  {detail}
                </PipelineDetail>
              ) : null}
            </li>
          ),
        )}
      </ol>
  );
}

function formatDuration(seconds) {
  const elapsed = Math.max(0, Math.floor(seconds || 0));
  return elapsed < 60
    ? elapsed + ' 秒'
    : Math.floor(elapsed / 60) + ' 分 ' + (elapsed % 60) + ' 秒';
}

const TRIAGE_ROUTES = [
  { value: 'auto', text: '交给 Agent 判断' },
  { value: 'fast', text: '普通技术图 / 流程图' },
  { value: 'seq', text: '时序图' },
  { value: 'dense', text: '复杂架构 / 高密度图' },
  { value: 'ui', text: '软件界面截图' },
  { value: 'skip', text: '装饰图 / 跳过' },
];

function ImageTriage({ images, base, runId, busy, readOnly, submit }) {
  const [choices, setChoices] = useState({});
  const [uncertainOnly, setUncertainOnly] = useState(false);
  const [preview, setPreview] = useState(null);
  const [index, setIndex] = useState(0);
  const imageUrl = (id) =>
    assetUrl(base + '/word/triage-image/' + id + '?run=' + runId);
  const visible = uncertainOnly ? images.filter((image) => image.suggested === 'auto') : images;
  const position = Math.min(index, visible.length - 1);
  const current = visible[position];
  return (
    <section className="image-triage">
      <h3>确认图片分流</h3>
      <p>{readOnly ? '查看本次转换使用的图片分类。' : '可逐张调整建议分类，也可以把拿不准的图交给 Agent。'}</p>
      {current ? (
        <div className="triage-viewer">
          <Pager itemLabel="图片" index={position} count={visible.length} onChange={setIndex} />
          <article className="triage-image">
            {current.preview ? (
              <button type="button" className="triage-thumbnail" onClick={() => setPreview(current.id)}
                aria-label={'查看图片 ' + current.id}>
                <img key={current.id} src={imageUrl(current.id)} alt={current.id} />
              </button>
            ) : <div className="triage-thumbnail">暂无可识别的图片</div>}
            <strong>{current.id}</strong>
            <div className="triage-description">
              <small title={current.context}>{current.context || '暂无图题说明'}</small>
              {current.status === 'need_convert' ? <small>源图片需要转换，请在验收时核对。</small> : null}
            </div>
            <Dropdown label={current.id + ' 的分类'} items={TRIAGE_ROUTES}
              value={readOnly ? (current.route || current.suggested) : (choices[current.id] || current.route || current.suggested)} disabled={busy || readOnly}
              onValueChange={(route) => setChoices((previous) => ({ ...previous, [current.id]: route }))} />
          </article>
        </div>
      ) : <p>当前没有待判断图片。</p>}
      <div className="triage-actions">
        <a className="button secondary" download href={assetUrl(base + '/files/word/stage1-report.md')}>
          下载体检报告
        </a>
        <Button aria-pressed={uncertainOnly} onClick={() => {
          setUncertainOnly(!uncertainOnly);
          setIndex(0);
        }}>
          {uncertainOnly ? '取消待判断筛选' : '只看待判断图片'}
        </Button>
        <Button disabled={busy || readOnly} onClick={() => submit(Object.fromEntries(images.map(({ id }) => [id, 'auto'])))}>
          全部交给 Agent
        </Button>
        <Button kind="primary" disabled={busy || readOnly} onClick={() => submit(Object.fromEntries(
          images.map(({ id, suggested }) => [id, choices[id] ?? suggested]),
        ))}>
          确认并继续
        </Button>
      </div>
      {preview ? (
        <Modal title={'图片 ' + preview} close={() => setPreview(null)}>
          <img className="triage-preview" src={imageUrl(preview)} alt={preview} />
        </Modal>
      ) : null}
    </section>
  );
}

function DiagnosticSummary({ base, stage, demo, close }) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [copyStatus, setCopyStatus] = useState('');
  const preview = useRef(null);

  const diagnose = async () => {
    setRunning(true);
    setResult(null);
    setCopyStatus('');
    try {
      const data = await api(base + '/' + stage + '/diagnostics',
        demo ? undefined : { method: 'POST', body: {} });
      setResult({ text: data.text });
    } catch (error) {
      setResult({ error: error.message });
    } finally {
      setRunning(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.text);
      setCopyStatus('已复制');
    } catch {
      preview.current?.focus();
      preview.current?.select();
      setCopyStatus('已选中文本，请按 Ctrl+C 复制。');
    }
  };

  return (
    <Modal title="运行诊断摘要" close={close} wide>
      <div className="form" aria-busy={running}>
        {running ? <p role="status">OpenCode 正在分析当前阶段的运行记录…</p>
          : result?.text ? (
            <label className="field">
              调查报告
              <textarea className="mono-input" ref={preview} rows={14} value={result.text} readOnly />
              <small>复制前请检查报告中的敏感信息。</small>
            </label>
          ) : result?.error ? <p className="error" role="alert">{result.error}</p>
          : <p>开始后，OpenCode 会在独立会话中分析当前阶段的近期日志和错误摘要。结果会显示在这里，诊断会话结束后自动清理。</p>}
        <div className="flow-actions">
          {result?.text ? (
            <Button type="button" kind="primary" onClick={copy}>复制报告</Button>
          ) : (
            <Button type="button" kind="primary" onClick={diagnose} disabled={running}>
              {running ? '诊断中…' : result?.error ? '重新诊断' : '确认并开始诊断'}
            </Button>
          )}
          {copyStatus ? <span role="status">{copyStatus}</span> : null}
        </div>
      </div>
    </Modal>
  );
}

function ExecutionCard({
  node,
  canRun,
  busy,
  formId,
  resume,
  base,
  stage,
  liveTokens,
  stop,
  answer,
  uploadReview,
}) {
  const history = node.attempts || [];
  const running = node.status === 'running';
  const elapsed = history.reduce(
    (sum, attempt) =>
      sum +
      Math.max(
        0,
        (attempt.ended || (running ? Date.now() / 1000 : attempt.started)) -
          attempt.started,
      ),
    0,
  );
  const counts = history
    .map((attempt) => attempt.tokens)
    .filter((value) => value != null);
  if (running && liveTokens != null) counts.push(liveTokens);
  const tokens = counts.length
    ? counts.reduce((a, b) => a + b, 0).toLocaleString()
    : '—';
  const [showHistory, setShowHistory] = useState(false);
  return (
    <section className="run-card">
      <div className="run-card-bar">
        <Status status={node.status} />
        <span>
          耗时 <strong>{formatDuration(elapsed)}</strong>
        </span>
        <span>
          Token <strong>{tokens}</strong>
        </span>
        <Button
          onClick={() => setShowHistory((value) => !value)}
          aria-expanded={showHistory}
        >
          执行记录 · {history.length}
        </Button>
        {running ? (
          <Button onClick={stop}>
            <Square size={14} />
            停止执行
          </Button>
        ) : (
          <Button
            kind="primary"
            type={resume ? "button" : "submit"}
            form={resume ? undefined : formId}
            onClick={resume}
            value="run"
            disabled={!canRun}
          >
            <Play size={14} />
            {stage === 'word' ? '开始转换' : '执行节点'}
          </Button>
        )}
      </div>
      {running && node.wordProgress ? (
        <p role="status">{node.wordProgress.phase}{node.wordProgress.detail ? ' · ' + node.wordProgress.detail : ''}</p>
      ) : null}
      {node.status === 'pending_images' ? (
        <p role="status">还有 {node.pendingFigureIds?.length || 0} 张图待补，请在「产物与比对」重试并合并。</p>
      ) : null}
      {showHistory ? (
        <ol className="run-history">
          {history.length ? (
            [...history].reverse().map((attempt) => (
              <li key={attempt.log}>
                <time>{new Date(attempt.started * 1000).toLocaleString()}</time>
                <Status
                  status={attempt.status || (running ? 'running' : 'failed')}
                />
                {formatDuration(
                  (attempt.ended ||
                    (running ? Date.now() / 1000 : attempt.started)) -
                    attempt.started,
                )}
                <span>{attempt.tokens?.toLocaleString() || '—'} Token</span>
                {attempt.ended ? (
                  <a
                    className="button secondary"
                    href={assetUrl(base + '/files/' + stage + '/' + attempt.log)}
                    download
                  >
                    下载执行日志
                  </a>
                ) : null}
              </li>
            ))
          ) : (
            <li>还没有执行记录。</li>
          )}
        </ol>
      ) : null}
      {node.answers?.length ? (
        <section className="flow-section form">
          <h2><CircleHelp size={19} /> 已确认的需求</h2>
          {node.answers.map(({ question, answer }, index) => (
            <label className="field" key={index}>
              {question}
              <textarea rows={2} value={answer} disabled />
            </label>
          ))}
        </section>
      ) : null}
      {node.status === 'question' && !node.triageImages ? (
        <>
          {stage === 'word' && (node.files || []).includes('visual-queue.md') ? (
            <label className="field">
              上传视觉回复 ZIP
              <input type="file" accept=".zip" disabled={busy} onChange={(event) => {
                const file = event.target.files[0];
                event.target.value = '';
                if (file) uploadReview('visual-replies', file);
              }} />
            </label>
          ) : null}
          <Clarification
            questions={node.questions}
            busy={busy}
            onSubmit={answer}
          />
        </>
      ) : null}
    </section>
  );
}

function NodeContainer({ stage, children }) {
  return stage ? (
    <div className="workflow-node-container panel">{children}</div>
  ) : (
    children
  );
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KiB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MiB';
}

const DEVELOP_STEPS = {
  develop: ['开发', Braces], replace: ['替换 SW 文件', Layers3],
  'small-it': ['小循环 IT', ListChecks], package: ['编译出包', Rocket],
  deploy: ['部署', Upload], 'large-it': ['大循环 IT', ListChecks],
};

function TestPlanEditor({ cycle, settings, change, scan, busy }) {
  const selection = cycle + 'Plan';
  const [draft, setDraft] = useState(null);
  const [cases, setCases] = useState([]);
  const [error, setError] = useState('');
  const active = settings.plans.find((plan) => plan.name === settings[selection]);
  const edit = () => {
    setDraft(active ? { ...active, runner: JSON.stringify(active.runner), original: active.name }
      : { name: '', path: '', cases: [], runner: '["python3", "-m", "pytest", "{case}"]' });
    setCases(active?.cases || []);
    setError('');
  };
  const changeDraft = (patch) => setDraft((old) => ({ ...old, ...patch }));
  return (
    <section className="flow-section form">
      <h3>{cycle === 'small' ? '小循环' : '大循环'}测试执行方案</h3>
      <div className="development-detail-columns">
        <div className="form">
      <Dropdown label="测试执行方案" value={settings[selection]} disabled={busy}
        items={settings.plans.map(({ name }) => ({ value: name, text: name }))}
        onValueChange={(name) => { change({ [selection]: name }); setDraft(null); }} />
      <div className="flow-actions">
        {active ? <Button type="button" disabled={busy} onClick={edit}>编辑方案</Button> : null}
        <Button type="button" disabled={busy} onClick={() => {
          setDraft({ name: '', path: '', cases: [], runner: '["python3", "-m", "pytest", "{case}"]' });
          setCases([]);
          setError('');
        }}>新建方案</Button>
      </div>
      {draft ? <>
        <Field label="方案名称" value={draft.name} disabled={busy} onChange={(e) => changeDraft({ name: e.target.value })} />
        <Field label="测试路径（相对测试项目目录）" value={draft.path} placeholder="留空扫描项目根目录"
          disabled={busy} onChange={(e) => { changeDraft({ path: e.target.value, cases: [] }); setCases([]); }} />
        <Button type="button" disabled={busy} onClick={async () => {
          try {
            setError('');
            const found = await scan(draft.path);
            setCases(found);
            changeDraft({ cases: draft.cases.filter((item) => found.includes(item)) });
            if (!found.length) setError('未找到 Python 测试函数、测试方法或可执行测试脚本。');
          } catch (failure) { setError(failure.message); }
        }}>扫描测试用例</Button>
        <Field label="单用例命令（JSON argv，{case} 为用例标识）" value={draft.runner} disabled={busy}
          onChange={(e) => changeDraft({ runner: e.target.value })} />
      </> : null}
      {error ? <p role="alert" className="error">{error}</p> : null}
        </div>
        <div className="form development-detail-aside">
          <h4>测试用例{draft ? ' · 已选 ' + draft.cases.length : active ? ' · ' + active.cases.length : ''}</h4>
          {!draft ? (active?.cases.length ? <ul className="development-cases">{active.cases.map((item) =>
            <li key={item}>{item}</li>)}</ul> : <p>选择已有方案，或新建方案后扫描用例。</p>) : null}
          {draft && cases.length ? <div className="development-cases">
          <Button type="button" disabled={busy} onClick={() => changeDraft({ cases })}>全选 {cases.length} 项</Button>
          {cases.map((item) => (
            <label key={item} className="check-field">
              <input type="checkbox" disabled={busy} checked={draft.cases.includes(item)} onChange={(e) =>
                changeDraft({ cases: e.target.checked ? [...draft.cases, item] : draft.cases.filter((id) => id !== item) })} />
              {item}
            </label>
          ))}
        </div> : null}
        {draft ? <Button type="button" kind="primary" disabled={busy || !draft.name.trim() || !draft.cases.length}
          onClick={async () => {
            try {
              const name = draft.name.trim();
              const plan = { name, path: draft.path, cases: draft.cases, runner: JSON.parse(draft.runner) };
              const plans = [...settings.plans.filter((item) => item.name !== name && item.name !== draft.original), plan];
              const patch = { plans, [selection]: name };
              for (const key of ['smallPlan', 'largePlan']) {
                if (draft.original && settings[key] === draft.original) patch[key] = name;
              }
              await change(patch, true);
              setDraft(null);
            } catch (failure) { setError(failure.message); }
          }}>保存执行方案</Button> : null}
        </div>
      </div>
    </section>
  );
}

function DevelopmentWorkspace({ base, workflow, skills, busy, modelReady, demo, action, refresh, notify }) {
  const [settings, setSettings] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [commandText, setCommandText] = useState({});
  const run = workflow.developmentRun;
  const node = workflow.stages.develop;
  const [testBoard, setTestBoard] = useState('small-it');
  const [debugStage, setDebugStage] = useState(null);
  const [answers, setAnswers] = useState([]);
  const running = run?.status === 'running';
  useEffect(() => {
    const controller = new AbortController();
    api(base + '/development/settings', { signal: controller.signal }).then((value) => {
      if (!controller.signal.aborted && value?.mode) setSettings(value);
    }).catch((error) => { if (!controller.signal.aborted) notify(error.message); });
    return () => controller.abort();
  }, [base]);

  if (!settings) return <p role="status">正在加载流程编排…</p>;
  const config = running || run?.status === 'question' ? run.settings : settings;
  const mode = config.mode;
  const smallEnabled = mode === 'small' || mode === 'full';
  const largeEnabled = mode === 'large' || mode === 'full';
  const sections = [...(smallEnabled ? ['small-it'] : []), ...(largeEnabled ? ['large-it'] : [])];
  const disabled = Boolean(demo || busy || run?.status === 'question');
  const update = async (patch, persist = false) => {
    const next = { ...settings, ...patch };
    if (persist) setSettings(await api(base + '/development/settings', { method: 'POST', body: next }));
    else setSettings(next);
  };
  const persist = () => update({ commands: Object.fromEntries(Object.entries(settings.commands)
    .map(([key, value]) => [key, commandText[key] === undefined ? value : JSON.parse(commandText[key])])) }, true);
  const events = (run?.events || []).filter(({ step, cycle, key }) =>
    !expanded || expanded === 'fork' || expanded === (key || (step === 'develop' ? cycle + '-develop' : step)));
  const activeBoard = sections.includes(testBoard) ? testBoard : sections[0];
  const cycle = activeBoard === 'small-it' ? 'small' : 'large';
  const snapshotPlan = run?.settings?.plans?.[run.settings[cycle + 'Plan']];
  const selectedPlan = snapshotPlan || settings.plans.find((plan) => plan.name === settings[cycle + 'Plan']);
  const results = run?.results?.[activeBoard] || Object.fromEntries((selectedPlan?.cases || []).map((item) => [item, 'pending']));
  const caseGroups = [
    ['未执行', ['pending']], ['已执行', ['passed', 'failed']], ['成功', ['passed']], ['失败', ['failed']],
  ];
  const launch = (body = {}) => action(async () => {
    if (run?.status !== 'question') await persist();
    await refresh(await api(base + '/development/run', { method: 'POST', body }));
    setAnswers([]);
  });
  const nodeCard = (cycle, step) => {
    const key = step === 'develop' ? cycle + '-develop' : step;
    const [title, icon] = DEVELOP_STEPS[step];
    const tone = run?.steps?.[key] || 'pending';
    const current = run?.current?.step === step && run.current.cycle === cycle;
    return {
      key, title: step.endsWith('-it') ? 'IT' : title, icon, tone, label: current ? '第 ' + run.current.round + ' 轮 · ' + LABELS[tone] : LABELS[tone],
      detail: step.endsWith('-it') ? <TestPlanEditor cycle={cycle} settings={settings} change={update}
        scan={async (path) => (await api(base + '/development/cases', { method: 'POST', body: { path } })).cases}
        busy={disabled} />
        : <section className="flow-section form">
          <h3>{title}{step === 'develop' ? '设置' : '命令'}</h3>
          <div className="development-detail-columns">
            {step === 'develop' ? <>
              <div className="form">
                <Dropdown label="执行技能" disabled={disabled} value={settings.skill}
                  items={skills.map(({ name }) => ({ value: name, text: name }))} onValueChange={(skill) => update({ skill })} />
                <p>两条分支共用开发技能。每轮开发都会读取已确认的需求。</p>
              </div>
              <label className="field">开发补充说明
                <textarea rows={4} value={settings.prompt} disabled={disabled} onChange={(e) => update({ prompt: e.target.value })} />
              </label>
            </> : <>
              <div className="form">
                <p>命令在 CPD 项目目录执行，每条命令写成 JSON argv 数组。</p>
                {step === 'replace' ? <p>填入替换已部署 SW 文件所需的命令。</p> : null}
              </div>
              <label className="field">命令数组
                <textarea rows={5} className="mono-input" disabled={disabled}
                  value={commandText[step] ?? JSON.stringify(settings.commands[step] || [], null, 2)}
                  onChange={(e) => setCommandText({ ...commandText, [step]: e.target.value })} />
              </label>
            </>}
          </div>
        </section>,
    };
  };
  const branches = [
    { key: 'small', title: '小循环', enabled: smallEnabled, nodes: ['develop', 'replace', 'small-it'].map((step) => nodeCard('small', step)) },
    { key: 'large', title: '大循环', enabled: largeEnabled, nodes: ['develop', 'package', 'deploy', 'large-it'].map((step) => nodeCard('large', step)) },
  ];
  const toggleBranch = (branch, checked) => {
    const small = branch === 'small' ? checked : smallEnabled;
    const large = branch === 'large' ? checked : largeEnabled;
    update({ mode: small && large ? 'full' : small ? 'small' : large ? 'large' : 'none' });
  };
  const fork = {
    key: 'fork', title: '流程选择', icon: WorkflowIcon, tone: mode === 'none' ? 'pending' : 'ready',
    label: mode === 'full' ? '小循环 → 大循环' : mode === 'small' ? '仅小循环' : mode === 'large' ? '仅大循环' : '未选择分支',
    detail: (
      <section className="flow-section form">
        <h3>流程编排</h3>
        <div className="development-detail-columns">
          {branches.map(({ key, title, enabled }) => (
            <section className="form development-branch-config" key={key}>
              <label className="check-field"><input type="checkbox" checked={enabled} disabled={disabled}
                onChange={(e) => toggleBranch(key, e.target.checked)} />执行{title}</label>
              <Field label={title + '次数'} type="number" min={1} max={30} value={settings[key]}
                disabled={disabled || !enabled || (key === 'small' && settings.untilPass)}
                onChange={(e) => update({ [key]: Number(e.target.value) })} />
              {key === 'small' ? <label className="check-field">
                <input type="checkbox" checked={settings.untilPass} disabled={disabled || !enabled}
                  onChange={(e) => update({ untilPass: e.target.checked })} />持续跑小循环直至 IT 通过
              </label> : <p>同时启用两条分支时，小循环通过后再开始大循环的开发。</p>}
            </section>
          ))}
        </div>
      </section>
    ),
  };
  return (
    <div className="form">
      <PipelineCard label="CPD 开发与验证 Pipeline" nodes={[fork]} branches={branches}
        expanded={expanded} setExpanded={setExpanded}>
        <div className="flow-actions development-run-actions">
          <Button type="button" disabled={disabled} onClick={() => action(async () => {
            await persist();
            notify('编排已保存');
          })}>保存编排</Button>
          {running ? <Button type="button" onClick={() => action(async () =>
            refresh(await api(base + '/stop', { method: 'POST', body: {} })))}>停止运行</Button>
            : <ConfirmButton label="开始开发与验证" detail="将运行所选流程、SW 替换或部署命令及保存的测试方案。"
              disabled={disabled || mode === 'none' || !workflow.wordReview || !modelReady}
              onConfirm={launch} kind="primary">开始开发与验证</ConfirmButton>}
          {run?.status ? <Status status={run.status} /> : null}
        </div>
        {!workflow.wordReview ? <p>运行前须在 Word 转 Markdown 页面确认文稿。</p> : null}
        {run?.error ? <p className="error" role="alert">{run.error}</p> : null}
      </PipelineCard>
      {run?.status === 'question' ? <section className="flow-section form">
        <h2>等待开发澄清</h2>
        {node.questions.map(({ question, options }, index) => <div className="form" key={index}>
          <Field label={question} value={answers[index] || ''} onChange={(e) =>
            setAnswers(Object.assign([...answers], { [index]: e.target.value }))} />
          {options?.length ? <Dropdown label={question + ' · 选项'} value={answers[index] || ''}
            items={options.map((option) => ({ value: option, text: option }))}
            onValueChange={(value) => setAnswers(Object.assign([...answers], { [index]: value }))} /> : null}
        </div>)}
        <Button disabled={busy || node.questions.some((_, index) => !answers[index]?.trim())}
          onClick={() => launch({ responses: answers })}>提交回答并继续</Button>
      </section> : null}
      {activeBoard ? <section className="flow-section form">
        <h2>验证看板</h2>
        <Dropdown label="查看测试详情" value={activeBoard} items={sections.filter((key) => key.endsWith('-it'))
          .map((key) => ({ value: key, text: DEVELOP_STEPS[key][0] }))} onValueChange={setTestBoard} />
        <div className="development-board">
          {caseGroups.map(([label, statuses]) => {
            const names = Object.entries(results).filter(([, status]) => statuses.includes(status)).map(([name]) => name);
            return <section className="panel development-result" key={label}>
              <h3>{label} <strong>{names.length}</strong></h3>
              {names.length ? <ul>{names.map((name) => <li key={name}>{name}</li>)}</ul> : <p>暂无用例</p>}
            </section>;
          })}
        </div>
      </section> : null}
      <section className="flow-section form">
        <h2>步骤日志</h2>
        {expanded && expanded !== 'fork' ? <p>当前步骤 · {expanded.endsWith('-develop') ? '开发' : DEVELOP_STEPS[expanded]?.[0]}</p> : null}
        {expanded && <Button type="button" onClick={() => setExpanded(null)}>显示所有步骤</Button>}
        {events.length ? <ol className="development-events">
          {[...events].reverse().map(({ time, step, round, message }, index) => (
            <li key={time + ':' + index}><time>{new Date(time * 1000).toLocaleTimeString()}</time>
              <strong>【{DEVELOP_STEPS[step]?.[0]}】第 {round} 轮</strong> {message}</li>
          ))}
        </ol> : <p>当前范围暂无步骤记录。</p>}
      </section>
      <div className="flow-actions">
        <Button onClick={() => setDebugStage('develop')}>开发诊断</Button>
        <Button onClick={() => setDebugStage('release')}>部署与测试诊断</Button>
        {workflow.stages.release.files?.includes('cpd-delivery.zip') ? <a className="button secondary" download
          href={assetUrl(base + '/files/release/cpd-delivery.zip')}>下载代码包</a> : null}
      </div>
      {workflow.stages.release.status === 'done' && (
        <form className="flow-section form" onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          action(async () => {
            const result = await api(base + '/push', { method: 'POST',
              body: { remote: fields.get('remote'), branch: fields.get('branch') } });
            notify('已推送 ' + result.remote + '/' + result.branch);
            refresh(await api(base));
          });
        }}>
          <h2>Git 交付</h2>
          <Field label="Git remote 名称" name="remote" defaultValue="origin" required />
          <Field label="目标分支" name="branch" required />
          <label className="check-field"><input type="checkbox" required />确认提交并推送本次变更</label>
          <Button type="submit" disabled={busy || demo}>提交并推送</Button>
        </form>
      )}
      {debugStage && <DiagnosticSummary base={base} stage={debugStage} demo={demo} close={() => setDebugStage(null)} />}
      <ActivityConsole url={base + '/activity/' + (expanded && expanded !== 'develop' ? 'release' : 'develop')}
        running={running} version={workflow.runId} status={node.status} />
    </div>
  );
}

export function WorkflowPage({
  page,
  demo,
  profile,
  authenticated,
  modelReady,
  protect,
  navigate,
  notify,
}) {
  const formId = useId();
  const [liveTokens, setLiveTokens] = useState(null);
  const [workflow, setWorkflow] = useState(null);
  const [skills, setSkills] = useState([]);
  const [working, setWorking] = useState(false);
  const [tab, setTab] = useState('run');
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const base = profile ? 'workflow/' + profile.id : null;
  const report = useEffectEvent(notify);
  useEffect(() => {
    if (!authenticated) return;
    const controller = new AbortController();
    api('skills', { signal: controller.signal })
      .then(setSkills)
      .catch((error) => {
        if (!controller.signal.aborted) report(error.message);
      });
    return () => controller.abort();
  }, [authenticated]);
  useEffect(() => {
    if (!authenticated || !base) return;
    const controller = new AbortController();
    let timer;
    let stopped = false;
    let previousState;
    const refresh = async () => {
      try {
        const value = await api(base, { signal: controller.signal });
        const serialized = JSON.stringify(value);
        if (!stopped && serialized !== previousState) {
          previousState = serialized;
          setWorkflow(value);
        }
        if (!stopped && value.busy) timer = setTimeout(refresh, 1000);
      } catch (error) {
        if (!controller.signal.aborted) report(error.message);
      }
    };
    refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [authenticated, base, working]);
  const action = async (fn) => {
    setWorking(true);
    try {
      await fn();
    } catch (error) {
      notify(error.message);
    } finally {
      setWorking(false);
    }
  };
  const post = async (path, body = {}) =>
    setWorkflow(await api(base + '/' + path, { method: 'POST', body }));
  const stage = STAGES.find((item) => item.id === page);
  const node = workflow?.stages[page];
  const next = STAGES.find(
    (item) => workflow?.stages[item.id].status !== 'done',
  );
  const busy = working || workflow?.busy;
  const eligible =
    stage &&
    workflow?.source &&
    STAGES.slice(0, STAGES.indexOf(stage)).every(
      (item) => workflow?.stages[item.id].status === 'done',
    );
  const jobState = stage && node?.status;
  const review = workflow?.wordReview;
  const pendingWordImages = workflow?.stages.word.status === 'pending_images';
  const readyForReview = page === 'word' && (jobState === 'done' || pendingWordImages);
  const needsReview = workflow?.stages.word.status === 'done' && !review;
  const reviewPending =
    needsReview && workflow?.stages.develop.status !== 'done';
  const wordPrepared = page === 'word' && ['convert', 'review'].includes(node?.wd2md_phase);
  const settingsDisabled = Boolean(busy || demo || readyForReview || wordPrepared || jobState === 'done');
  const activeStage = STAGES.find(
    (item) => workflow?.stages[item.id]?.status === 'running',
  );
  const canRun =
    eligible && modelReady && !busy &&
    !['done', 'pending_images', 'question'].includes(jobState) &&
    !node?.triageImages?.length && (page !== 'develop' || !reviewPending);
  const save = (body, immediately) =>
    action(async () => {
      if (body.pipeline !== undefined) {
        try {
          body.pipeline = JSON.parse(body.pipeline);
        } catch {
          throw new Error('流水线 JSON 格式无效');
        }
      }
      await post(page + '/settings', body);
      if (immediately) {
        setTab('run');
        await post(page + '/run');
      } else notify('节点配置已保存');
    });
  const openWordReview = () => setTab('artifacts');
  const settings = node ? (
    <NodeSettings
      key={workflow.runId + ':' + node.skill + ':' + skills.length}
      node={node}
      stage={page}
      skills={skills}
      disabled={settingsDisabled}
      save={save}
      formId={formId}
    />
  ) : null;
  const execution = node ? (
    <ExecutionCard
      node={node}
      canRun={canRun}
      busy={busy}
      formId={formId}
      base={base}
      stage={page}
      resume={wordPrepared ? () => action(() => {
        setLiveTokens(null);
        return post(page + '/run');
      }) : undefined}
      liveTokens={liveTokens}
      stop={() => action(() => post('stop'))}
      uploadReview={(target, file) =>
        action(async () =>
          setWorkflow(
            await api(base + '/word/' + target, {
              method: 'PUT',
              raw: true,
              body: file,
            }),
          ),
        )
      }
      answer={(responses) =>
        action(() => {
          setLiveTokens(null);
          return post(page + '/run', { responses });
        })
      }
    />
  ) : null;
  const upload =
    node && page === 'word' ? (
      <section className="flow-section source-upload">
        <label className="upload-tile">
          <Upload size={22} />
          <strong>{workflow.source ? '替换 Word 文档' : '上传 Word 文档'}</strong>
            <small>.docx · 不超过 20 MiB</small>
            <input
              type="file"
              accept=".docx"
              disabled={busy || readyForReview || wordPrepared || demo}
              onChange={(event) => {
                const file = event.target.files[0];
                event.target.value = '';
                if (file)
                  action(async () =>
                    setWorkflow(
                      await api(base + '/source', {
                        method: 'PUT',
                        raw: true,
                        body: file,
                      }),
                    ),
                  );
              }}
            />
          </label>
        {workflow.source ? (
          <span>
            <Check size={15} />
            源文档已上传 · {workflow.sourceFiles?.find((name) => name.endsWith('.docx')) || 'source.docx'}
          </span>
        ) : null}
      </section>
    ) : null;
  const stageIndex = STAGES.indexOf(stage);
  const previousStage = STAGES[stageIndex - 1];
  const followingStage = STAGES[stageIndex + 1];
  const canRestart = Boolean(!demo && workflow?.runId && node && (
    node.status !== 'pending' || node.attempts?.length
  ));
  const header = stage ? (
    <Heading title={stage.name} text={stage.detail}>
      <div className="workflow-heading-actions">
        {page === 'word' && base && authenticated ? (
          <Button type="button" onClick={() => setDiagnosticsOpen(true)}>
            <FileSearch size={15} /> 生成诊断摘要
          </Button>
        ) : null}
        <ConfirmButton
          label="重新开始"
          detail={followingStage
            ? '将清除当前节点及后续节点的运行记录和产物。保留已上传原文、节点配置和业务项目中的文件。'
            : '将清除此节点的运行记录和产物。保留前序结果、流水线配置和业务项目中的文件。'}
          disabled={!canRestart || busy}
          confirmKind="danger"
          confirmText="确认重新开始"
          onConfirm={async () => {
            await post(page + '/restart', { run: workflow.runId });
            setLiveTokens(null);
            setTab('run');
          }}
        >重新开始</ConfirmButton>
        <Button disabled={!previousStage} onClick={() => navigate(previousStage.id)}>
          <ChevronLeft size={15} /> 上一个流程
        </Button>
        <Button disabled={!followingStage} onClick={() => navigate(followingStage.id)}>
          下一个流程 <ChevronRight size={15} />
        </Button>
        <Button onClick={() => navigate('workspace')}>
          返回工作台 <ArrowRight size={15} />
        </Button>
      </div>
    </Heading>
  ) : (
    <Heading
      title="开发工作台"
      text={
        profile ? '当前环境 · ' + profile.name : '选择环境后开始 CPD 工作流。'
      }
    >
      <Button onClick={() => navigate('profiles')}>
        管理环境 <ArrowRight size={15} />
      </Button>
    </Heading>
  );

  return (
    <>
      {header}
      {diagnosticsOpen && base && stage ? (
        <DiagnosticSummary base={base} stage={stage.id} demo={demo} close={() => setDiagnosticsOpen(false)} />
      ) : null}
      <NodeContainer stage={stage}>
        {!stage ? (
          <section className="workflow-map" aria-label="CPD 工作流">
            {STAGES.map(({ id, index, name, detail, icon: Icon }) => (
              <button
                key={id}
                className="workflow-node"
                onClick={() => navigate(id)}
              >
                <div className="node-top">
                  <span>{index}</span>
                  <Status status={workflow?.stages[id]?.status} />
                </div>
                <Icon size={25} />
                <strong>{name}</strong>
                <small>{detail}</small>
                <span className="node-link">
                  打开节点 <ArrowRight size={15} />
                </span>
              </button>
            ))}
          </section>
        ) : null}
        {!authenticated ? (
          <section className="flow-section flow-prompt">
            <h2>解锁工作区</h2>
            <Button kind="primary" onClick={() => protect(() => {})}>
              输入访问口令
            </Button>
          </section>
        ) : !profile ? (
          <section className="flow-section flow-prompt">
            <h2>需要一个联调环境</h2>
            <Button kind="primary" onClick={() => navigate('profiles')}>
              配置环境
            </Button>
          </section>
        ) : !workflow ? (
          <p role="status">正在读取工作流…</p>
        ) : null}
        {!stage && workflow ? (
          <section className="flow-section overview-controls">
            <div>
              <h2>一键运行</h2>
              <p>
                先上传
                Word、配置模型和保存流水线。运行时按节点顺序执行，遇到澄清问题会暂停。
              </p>
            </div>
            {workflow.busy ? (
              <Button onClick={() => action(() => post('stop'))}>
                <Square size={15} />
                停止运行
              </Button>
            ) : pendingWordImages ? (
              <Button kind="primary" onClick={() => navigate('word')}>
                前往 Word 节点补图 <ArrowRight size={15} />
              </Button>
            ) : reviewPending ? (
              <Button kind="primary" onClick={() => navigate('word')}>
                核对 PDF 与 Markdown <ArrowRight size={15} />
              </Button>
            ) : next ? (
              <Button kind="primary" onClick={() => navigate(next.id)}>
                打开当前节点 <ArrowRight size={15} />
              </Button>
            ) : (
              <ConfirmButton
                label="新建工作流"
                detail="当前页面将切换到新的运行记录。"
                onConfirm={async () => {
                  await post('reset');
                  setTab('run');
                }}
              >
                新建工作流
              </ConfirmButton>
            )}
          </section>
        ) : null}
        {page === 'develop' && workflow ? (
          <DevelopmentWorkspace key={workflow.runId || 'pending'} base={base} workflow={workflow} skills={skills}
            busy={busy} demo={demo} modelReady={modelReady} action={action} refresh={setWorkflow} notify={notify} />
        ) : null}
        {page === 'word' && node ? (
          <>
            <Tabs
              items={[
                ['run', '配置与运行'],
                ['artifacts', '产物与比对'],
              ]}
              value={tab}
              onValueChange={setTab}
            >
              <Tab value="run" active={tab === 'run'}>
                {page === 'word' ? (
                  <WordPipeline
                    sourceReady={workflow.source}
                    status={jobState}
                    node={node}
                    base={base}
                    triage={(node.triageImages || node.triageHistory)?.length ? (
                      <ImageTriage key={workflow.runId} images={node.triageImages || node.triageHistory} base={base}
                        runId={workflow.runId} busy={busy} readOnly={!node.triageImages?.length} submit={(triage) => action(() => {
                          setLiveTokens(null);
                          return post('word/run', { triage });
                        })} />
                    ) : null}
                    reviewed={Boolean(review)}
                    upload={upload}
                    settings={settings}
                    compare={openWordReview}
                    complete={() => navigate('develop')}
                    execution={execution}
                  />
                ) : (
                  <>
                    {settings}
                    {execution}
                  </>
                )}
                <ActivityConsole
                  url={base + '/activity/' + page}
                  running={jobState === 'running'}
                  version={workflow.runId}
                  status={jobState}
                  onTokens={setLiveTokens}
                />
              </Tab>
              <Tab value="artifacts" active={tab === 'artifacts'}>
                {readyForReview && !node.pdfReady ? (
                  <section className="flow-section">
                    <h2>原文 PDF</h2>
                    <p>
                      {node.pdfError ||
                        '缺少原文 PDF。请将本次上传的 Word 导出为 PDF 后上传。'}
                    </p>
                    <label className="upload-tile">
                      上传该 Word 的 PDF
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        disabled={busy}
                        onChange={(event) => {
                          const file = event.target.files[0];
                          event.target.value = '';
                          if (file)
                            action(async () =>
                              setWorkflow(
                                await api(base + '/word/pdf', {
                                  method: 'PUT',
                                  raw: true,
                                  body: file,
                                }),
                              ),
                            );
                        }}
                      />
                    </label>
                  </section>
                ) : null}
                {readyForReview ? (
                  <Suspense fallback={<p role="status">正在打开比对…</p>}>
                    <WordComparison
                      base={base}
                      digest={workflow.runId}
                      pdfReady={node.pdfReady}
                      pendingFigureIds={node.pendingFigureIds || []}
                      figureFailures={node.figureFailures}
                      revision={workflow.wordRevision}
                      issues={workflow.revisionIssues || []}
                      umlFiles={(node.files || []).filter((name) => /^F[0-9]+\.puml$/.test(name))}
                      sourceImages={(node.files || []).filter((name) => IMAGES.test(name))}
                      revising={workflow.revising}
                      revisionProgress={workflow.revisionProgress}
                      revisionActivity={
                        <ActivityConsole url={base + '/activity/word'} running={Boolean(workflow.revising)}
                          version={workflow.runId} status={workflow.revising ? 'running' : 'done'} />
                      }
                      onRevision={async (operation, payload) => {
                        setWorking(true);
                        try {
                          await post('word/revisions/' + operation, { ...payload, run: workflow.runId });
                          return true;
                        } catch (error) {
                          notify(error.message);
                          return false;
                        } finally {
                          setWorking(false);
                        }
                      }}
                      confirmed={review}
                      busy={busy}
                      onConfirm={() => action(() => post('word/review'))}
                    />
                  </Suspense>
                ) : null}
                <Artifacts
                  key={workflow.runId + page}
                  base={base}
                  stage={page}
                  files={node.files}
                  source={page === 'word' ? workflow.sourceFiles : []}
                  intermediateTools={page === 'word' && workflow.source ? (
                    <div className="intermediate-tools">
                      <span>
                        中间产物 · {node.intermediate?.files || 0} 个文件 · {formatBytes(node.intermediate?.bytes || 0)}
                        {node.skill === 'wd2md' && jobState !== 'done' ? ' · 转换完成后可清理' : ''}
                      </span>
                      <DeleteButton
                        label="删除中间产物"
                        detail="删除本次转换的中间产物，原文、比对文件和交付产物会保留。"
                        disabled={busy || !node.intermediate?.files || (node.skill === 'wd2md' && jobState !== 'done')}
                        onDelete={() => post('word/clear-intermediate')}
                      />
                    </div>
                  ) : null}
                />
              </Tab>
            </Tabs>
            {page === 'develop' && (reviewPending || pendingWordImages) ? (
              <section className="flow-section">
                <p>{pendingWordImages ? '先补齐 Word 节点的待转写技术图，再确认文稿。'
                  : '先对照原文 PDF 与生成的 Markdown，确认后才能开始开发。'}</p>
                <Button onClick={() => navigate('word')}>返回 Word 比对</Button>
              </section>
            ) : null}
            {jobState === 'done' && page === 'develop' ? (
              <div className="flow-actions stage-next">
                <Button
                  kind="primary"
                  onClick={() => navigate(STAGES[STAGES.indexOf(stage) + 1].id)}
                >
                  进入下一节点 <ArrowRight size={15} />
                </Button>
              </div>
            ) : null}
            {page === 'release' && jobState === 'done' ? (
              <form
                className="flow-section form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const fields = new FormData(event.currentTarget);
                  action(async () => {
                    const result = await api(base + '/push', {
                      method: 'POST',
                      body: {
                        remote: fields.get('remote'),
                        branch: fields.get('branch'),
                      },
                    });
                    notify('已推送 ' + result.remote + '/' + result.branch);
                    setWorkflow(await api(base));
                  });
                }}
              >
                <h2>
                  <GitBranch size={19} /> Git 交付
                </h2>
                <p>
                  IT 已通过。可下载代码包，或使用 CPD 仓库中已配置的 Git remote
                  推送已验证的变更。
                </p>
                <label className="field">
                  Git remote 名称
                  <input name="remote" defaultValue="origin" required />
                </label>
                <label className="field">
                  目标分支
                  <input
                    name="branch"
                    required
                    placeholder="例如 feature/cpd-update"
                  />
                </label>
                <label className="check-field">
                  <input type="checkbox" required />
                  确认提交并推送本次变更
                </label>
                <div>
                  <Button kind="primary" disabled={busy}>
                    <GitMerge size={15} />
                    提交并推送
                  </Button>
                </div>
                {workflow.push ? (
                  <p>
                    已推送 {workflow.push.remote}/{workflow.push.branch} ·{' '}
                    {workflow.push.commit.slice(0, 12)}
                  </p>
                ) : null}
              </form>
            ) : null}
          </>
        ) : null}
        {!stage && activeStage ? (
          <ActivityConsole
            url={base + '/activity/' + activeStage.id}
            running
            version={workflow.runId}
            status="running"
          />
        ) : null}
      </NodeContainer>
    </>
  );
}

export function SkillUpload({ authenticated, protect, notify, openSkill }) {
  const [skills, setSkills] = useState([]);
  const [busy, setBusy] = useState(false);
  const report = useEffectEvent(notify);
  useEffect(() => {
    if (!authenticated) return;
    const controller = new AbortController();
    api('skills', { signal: controller.signal })
      .then(setSkills)
      .catch((error) => {
        if (!controller.signal.aborted) report(error.message);
      });
    return () => controller.abort();
  }, [authenticated]);
  const remove = async (name) => {
    await api('skills/' + encodeURIComponent(name), { method: 'DELETE' });
    setSkills((current) => current.filter((skill) => skill.name !== name));
    notify('技能已删除');
  };
  return (
    <>
      <SkillCards
        open={openSkill}
        available={
          skills.length ? new Set(skills.map((skill) => skill.name)) : null
        }
        onDelete={authenticated ? remove : null}
      />
      <section className="flow-section">
        <h2>自定义技能</h2>
        {authenticated ? (
          <label className="upload-tile">
            <Upload size={21} />
            <strong>上传技能 ZIP</strong>
            <small>包含 SKILL.md · 不超过 20 MiB</small>
            <input
              type="file"
              accept=".zip"
              disabled={busy}
              onChange={async (event) => {
                const file = event.target.files[0];
                event.target.value = '';
                if (!file) return;
                setBusy(true);
                try {
                  const result = await api('skills', {
                    method: 'PUT',
                    raw: true,
                    body: file,
                  });
                  setSkills(await api('skills'));
                  notify('技能已导入 · ' + result.name);
                } catch (error) {
                  notify(error.message);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
        ) : (
          <Button onClick={() => protect(() => {})}>解锁后上传</Button>
        )}
        <ul className="uploaded-skills">
          {skills
            .filter((skill) => skill.origin === 'uploaded')
            .map((skill) => (
              <li key={skill.name}>
                <FileText size={17} />
                <strong>{skill.name}</strong>
                <span>{skill.description}</span>
                <DeleteButton
                  label={'删除技能：' + skill.name}
                  detail="会删除上传的技能文件。"
                  disabled={busy}
                  onDelete={() => remove(skill.name)}
                />
              </li>
            ))}
        </ul>
      </section>
    </>
  );
}
