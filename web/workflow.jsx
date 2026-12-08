import {
  lazy,
  Suspense,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  Braces,
  Check,
  ChevronDown,
  CircleHelp,
  FileText,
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
import { api } from './api';
import { SkillCards, TerminalPanel } from './dashboard';
import {
  Button,
  ConfirmButton,
  DeleteButton,
  Heading,
  Modal,
  Select,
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
    name: 'CPD 自动开发',
    detail: '根据确认的需求，在 CPD 项目中生成或修改代码。',
    icon: Braces,
  },
  {
    id: 'release',
    index: '03',
    name: '出包、部署与 IT',
    detail: '按流水线出包、部署和执行集成测试，交付已验证的代码。',
    icon: Rocket,
  },
];

const LABELS = {
  pending: '待开始',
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
      <section className="home-hero">
        <div className="home-copy">
          <div className="home-label">
            <WorkflowIcon size={17} /> CPD 开发工作流
          </div>
          <h1>
            从设计文档
            <br />
            到可交付代码<span>。</span>
          </h1>
          <p>
            导入 SDFS 文档，由 Agent 解析需求、修改 CPD
            项目，再按流水线完成出包、部署和集成测试。
          </p>
          <Button kind="primary" onClick={() => navigate('workspace')}>
            打开开发工作台 <ArrowRight size={17} />
          </Button>
        </div>
        <div className="home-flow" aria-label="流程导航">
          {STAGES.map(({ id, index, name, detail, icon: Icon }) => (
            <button key={id} className="home-step" onClick={() => navigate(id)}>
              <span className="flow-index">{index}</span>
              <span className="flow-icon">
                <Icon size={22} />
              </span>
              <span>
                <strong>{name}</strong>
                <small>{detail}</small>
              </span>
              <ArrowRight size={16} />
            </button>
          ))}
        </div>
      </section>
      <div className="home-links">
        <button onClick={() => navigate('profiles')}>
          <Layers3 size={21} />
          <span>
            <strong>环境配置</strong>
            <small>配置 CPD 项目、测试目录和上下位机。</small>
          </span>
          <ArrowRight size={16} />
        </button>
        <button onClick={() => navigate('skills')}>
          <Braces size={21} />
          <span>
            <strong>技能库</strong>
            <small>管理各工作流节点使用的技能。</small>
          </span>
          <ArrowRight size={16} />
        </button>
      </div>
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

function Collapsible({ terminalProps }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="console-drawer">
      <button
        className="console-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Terminal size={17} />
        共享终端
        <ChevronDown size={16} />
      </button>
      {open ? <TerminalPanel {...terminalProps} /> : null}
    </section>
  );
}

function formatAgentLog(raw = '') {
  return raw
    .split('\n')
    .map((line) => {
      if (!line.startsWith('{')) return line;
      try {
        const event = JSON.parse(line);
        const part = event.part || {};
        if (event.type === 'text') return part.text || '';
        if (event.type === 'tool_use') {
          const state = part.state || {};
          return [
            '› ' +
              (part.tool || '工具') +
              (state.title ? ' · ' + state.title : ''),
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
    })
    .filter(Boolean)
    .join('\n');
}

function ActivityConsole({ url, running, version, status }) {
  const [logs, setLogs] = useState('');
  const [error, setError] = useState('');
  const screen = useRef(null);
  const follow = useRef(true);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    const read = async () => {
      try {
        const data = await api(url, { signal: controller.signal });
        if (!controller.signal.aborted) {
          setLogs(
            [formatAgentLog(data['agent.log']), data['pipeline.log']]
              .filter(Boolean)
              .join('\n'),
          );
          setError('');
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      } finally {
        if (running && !controller.signal.aborted)
          timer = setTimeout(read, 900);
      }
    };
    read();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, running, version]);
  useEffect(() => {
    if (follow.current && screen.current)
      screen.current.scrollTop = screen.current.scrollHeight;
  }, [logs]);
  return (
    <section className="terminal-panel activity-console">
      <div className="terminal-top">
        <div>
          <Terminal size={16} />
          <h2>Agent 执行日志</h2>
        </div>
        <Status status={status} />
      </div>
      <pre
        ref={screen}
        aria-label="Agent 执行日志"
        tabIndex={0}
        onScroll={(event) => {
          const pane = event.currentTarget;
          follow.current =
            pane.scrollHeight - pane.clientHeight - pane.scrollTop < 24;
        }}
      >
        {error ||
          logs ||
          (running
            ? '正在等待 OpenCode 输出…'
            : '执行节点后，Agent 的回复和工具输出会实时显示在这里。')}
      </pre>
    </section>
  );
}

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

function Artifacts({ base, stage, files, source }) {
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
  if (!entries.length && !images.length)
    return (
      <section className="flow-section">
        <p>暂无可查看的产物。</p>
      </section>
    );
  return (
    <section className="flow-section" aria-labelledby={headingId}>
      <h2 id={headingId}>产物与比对</h2>
      {images.length ? (
        <div className="diagram-grid">
          {images.map(([group, name]) => {
            const download = '/api/' + url(group, name);
            return (
              <article className="diagram-card" key={group + name}>
                <button
                  className="diagram-thumbnail"
                  aria-label={'预览 ' + name}
                  onClick={() => setZoom({ name, download })}
                >
                  <img
                    loading="lazy"
                    src={download + '?preview=1'}
                    alt={name}
                  />
                </button>
                <div className="diagram-caption">
                  <strong>{name}</strong>
                  <Button
                    aria-label={'放大 ' + name}
                    onClick={() => setZoom({ name, download })}
                  >
                    <ZoomIn size={16} />
                  </Button>
                  <a
                    className="button secondary"
                    href={download}
                    download
                    aria-label={'下载 ' + name}
                  >
                    <ArrowDownToLine size={16} />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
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
              href={'/api/' + url(group, name)}
              download
            >
              <ArrowDownToLine size={15} />
              下载
            </a>
          </li>
        ))}
      </ul>
      {selected ? (
        <div className="selected-artifact">
          <h3>{selected[1]}</h3>
          <TextPreview key={selected.join('/')} url={url(...selected)} />
        </div>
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

function NodeSettings({ node, stage, skills, busy, save, run, stop }) {
  if (node.status === 'done')
    return (
      <section className="flow-section node-settings-summary">
        <div className="node-settings-heading">
          <h2>节点配置</h2>
          <Status status={node.status} />
        </div>
        {stage === 'word' ? <p>已使用 WD2MD 生成 Markdown。</p> : null}
      </section>
    );
  return (
    <form
      className="flow-section form"
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const body = {
          skill: fields.get('skill'),
          prompt: fields.get('prompt'),
        };
        if (stage === 'release') body.pipeline = fields.get('pipeline');
        save(body, event.nativeEvent.submitter?.value === 'run');
      }}
    >
      <div className="node-settings-heading">
        <h2>节点配置</h2>
        <Status status={node.status} />
      </div>
      {node.error ? (
        <p className="error" role="alert">
          {node.error}
        </p>
      ) : null}
      <label className="field">
        执行技能
        {stage === 'word' ? (
          <>
            <strong className="locked-skill">WD2MD</strong>
            <input type="hidden" name="skill" value="wd2md" />
          </>
        ) : (
          <Select
            name="skill"
            label="执行技能"
            defaultValue={
              skills.find((skill) => skill.name === node.skill)?.name ||
              skills[0]?.name
            }
            items={skills.map((skill) => ({
              value: skill.name,
              text: skill.name,
            }))}
          />
        )}
      </label>
      <label className="field">
        {stage === 'release' ? '流水线执行计划' : '给 Agent 的补充说明'}
        <textarea
          name="prompt"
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
        <Button disabled={busy} type="submit" value="save">
          保存配置
        </Button>
        {node.status === 'running' ? (
          <Button type="button" onClick={stop}>
            <Square size={14} />
            停止执行
          </Button>
        ) : node.status !== 'question' ? (
          <Button
            disabled={busy || !run}
            kind="primary"
            type="submit"
            value="run"
          >
            <Play size={15} />
            {stage === 'release' ? '运行出包、部署与 IT' : '执行节点'}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function WordPipeline({
  sourceReady,
  status,
  reviewed,
  upload,
  settings,
  compare,
  complete,
}) {
  const [expanded, setExpanded] = useState(null);
  const id = useId();
  const converted = status === 'done';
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
      title: '节点配置与运行',
      label: LABELS[status] || LABELS.pending,
      icon: Play,
      tone: status === 'pending' && sourceReady ? 'ready' : status,
      detail: settings,
    },
    {
      key: 'compare',
      title: '产物比对',
      label: reviewed ? '已确认' : converted ? '待比对' : 'PDF 与 Markdown',
      icon: FileText,
      tone: reviewed ? 'done' : converted ? 'ready' : 'pending',
      action: compare,
    },
    {
      key: 'complete',
      title: '完成',
      label: reviewed ? '进入 CPD 自动开发' : '打开下一节点',
      icon: Check,
      tone: reviewed ? 'done' : 'pending',
      action: complete,
    },
  ];
  return (
    <section className="word-pipeline" aria-label="Word 转 Markdown Pipeline">
      <header className="pipeline-heading">
        <WorkflowIcon size={16} />
        <h2>Pipeline</h2>
      </header>
      <ol className="pipeline-track" role="list">
        {nodes.map(
          ({ key, title, label, icon: Icon, tone, action, detail }, index) => (
            <li
              key={key}
              className="pipeline-stop"
              role="listitem"
              style={{ '--anchor': index }}
              data-tone={tone}
              data-link={
                tone === 'done' ? nodes[index + 1]?.tone || 'done' : 'pending'
              }
            >
              <button
                type="button"
                className="pipeline-step"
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
              {detail ? (
                <div
                  id={id + '-' + key}
                  className="pipeline-detail"
                  data-expanded={expanded === key}
                  inert={expanded !== key}
                >
                  <div className="pipeline-detail-inner">
                    <div className="pipeline-detail-panel">
                      {detail}
                    </div>
                  </div>
                </div>
              ) : null}
            </li>
          ),
        )}
      </ol>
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

export function WorkflowPage({
  page,
  profile,
  authenticated,
  hasKey,
  protect,
  navigate,
  notify,
  terminalProps,
}) {
  const [workflow, setWorkflow] = useState(null);
  const [skills, setSkills] = useState([]);
  const [working, setWorking] = useState(false);
  const [automatic, setAutomatic] = useState(false);
  const [tab, setTab] = useState('run');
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
    const refresh = async () => {
      try {
        const value = await api(base, { signal: controller.signal });
        if (!stopped) setWorkflow(value);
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
  const readyForReview =
    page === 'word' && jobState === 'done' && node.pdfReady;
  const needsReview = workflow?.stages.word.status === 'done' && !review;
  const reviewPending =
    needsReview && workflow?.stages.develop.status !== 'done';
  const activeStage = STAGES.find(
    (item) => workflow?.stages[item.id]?.status === 'running',
  );
  const canRun =
    eligible && hasKey && !busy && (page !== 'develop' || !reviewPending);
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
    <>
      <NodeSettings
        key={node.skill + ':' + skills.length}
        node={node}
        stage={page}
        skills={skills}
        busy={busy}
        run={canRun}
        save={save}
        stop={() => action(() => post('stop'))}
      />
      {jobState === 'question' ? (
        <Clarification
          questions={node.questions}
          busy={busy}
          onSubmit={(responses) =>
            action(() => post(page + '/run', { responses }))
          }
        />
      ) : null}
    </>
  ) : null;
  const upload =
    node && page === 'word' ? (
      <section className="flow-section source-upload">
        {jobState === 'done' ? (
          <p>源文档已锁定，原文可在产物与比对中下载。</p>
        ) : (
          <label className="upload-tile">
            <Upload size={22} />
            <strong>
              {workflow.source ? '替换 Word 文档' : '上传 Word 文档'}
            </strong>
            <small>.docx · 不超过 20 MiB</small>
            <input
              type="file"
              accept=".docx"
              disabled={busy}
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
        )}
        {workflow.source ? (
          <span>
            <Check size={15} />
            源文档已上传
          </span>
        ) : null}
      </section>
    ) : null;
  const header = stage ? (
    <Heading title={stage.name} text={stage.detail}>
      <Button onClick={() => navigate('workspace')}>
        返回工作台 <ArrowRight size={15} />
      </Button>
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
            ) : reviewPending ? (
              <Button kind="primary" onClick={() => navigate('word')}>
                核对 PDF 与 Markdown <ArrowRight size={15} />
              </Button>
            ) : next ? (
              <div className="flow-actions">
                {workflow.source &&
                workflow.stages.release.pipeline &&
                hasKey &&
                workflow.stages[next.id].status !== 'question' ? (
                  <>
                    <label className="check-field">
                      <input
                        type="checkbox"
                        checked={automatic}
                        onChange={(event) => setAutomatic(event.target.checked)}
                      />
                      确认执行出包、部署与 IT
                    </label>
                    <Button
                      disabled={busy || !automatic}
                      kind="primary"
                      onClick={() =>
                        action(() =>
                          post(next.id + '/run', { automatic: true }),
                        )
                      }
                    >
                      <Play size={15} />
                      一键运行
                    </Button>
                  </>
                ) : (
                  <Button kind="primary" onClick={() => navigate(next.id)}>
                    打开当前节点 <ArrowRight size={15} />
                  </Button>
                )}
              </div>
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
        {stage && node ? (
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
                    reviewed={Boolean(review)}
                    upload={upload}
                    settings={settings}
                    compare={openWordReview}
                    complete={() => navigate('develop')}
                  />
                ) : (
                  settings
                )}
                <ActivityConsole
                  url={base + '/activity/' + page}
                  running={jobState === 'running'}
                  version={workflow.runId}
                  status={jobState}
                />
              </Tab>
              <Tab value="artifacts" active={tab === 'artifacts'}>
                {page === 'word' && workflow.source ? (
                  <section className="flow-section intermediate-panel">
                    <div>
                      <h2>中间产物</h2>
                      <p>
                        {node.intermediate?.files || 0} 个文件 ·{' '}
                        {formatBytes(node.intermediate?.bytes || 0)}
                      </p>
                      {node.skill === 'wd2md' && jobState !== 'done' ? (
                        <p>WD2MD 转换完成后可清理。</p>
                      ) : null}
                    </div>
                    <DeleteButton
                      label="删除中间产物"
                      detail="删除本次转换的中间产物，原文、比对文件和交付产物会保留。"
                      disabled={
                        busy ||
                        !node.intermediate?.files ||
                        (node.skill === 'wd2md' && jobState !== 'done')
                      }
                      onDelete={() => post('word/clear-intermediate')}
                    />
                  </section>
                ) : null}
                {page === 'word' && jobState === 'done' && !node.pdfReady ? (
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
                      confirmed={review}
                      busy={busy}
                      onConfirm={(notes) =>
                        action(() => post('word/review', { notes }))
                      }
                    />
                  </Suspense>
                ) : null}
                <Artifacts
                  base={base}
                  stage={page}
                  files={node.files}
                  source={page === 'word' ? workflow.sourceFiles : []}
                />
              </Tab>
            </Tabs>
            {page === 'develop' && reviewPending ? (
              <section className="flow-section">
                <p>先对照原文 PDF 与生成的 Markdown，确认后才能开始开发。</p>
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
        <Collapsible terminalProps={terminalProps} />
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
