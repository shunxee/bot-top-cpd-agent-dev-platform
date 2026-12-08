import { Activity, useEffect, useEffectEvent, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Check,
  ChevronDown,
  Home as HomeIcon,
  Folder,
  Layers3,
  LayoutDashboard,
  LockKeyhole,
  Menu,
  Network,
  Settings2,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import { api } from './api';
import { ModelForm, ProfileForm } from './configuration';
import { SkillCards } from './dashboard';
import { Home, WorkflowPage, SkillUpload, STAGES } from './workflow';
import { DocsPage, ModelPage, ProfilesPage } from './pages';
import { Button, Field, Heading, IconTile, Modal } from './ui';
import './styles.css';

const MODEL_URL = 'http://models.sicarrier.com/v1';
const NAV = [
  ['home', '主页', HomeIcon],
  ['workspace', '开发工作台', LayoutDashboard],
  ['profiles', '环境配置', Network],
  ['docs', '项目文档', Folder],
  ['skills', '技能库', Layers3],
  ['model', '模型设置', Settings2],
];

const initialState = {
  profiles: [],
  terminal: null,
  hasKey: false,
  model: 'GLM5.3-Flash',
  baseURL: MODEL_URL,
  engineReady: false,
};

const availablePages = [
  ...NAV.map(([id]) => id),
  ...STAGES.map(({ id }) => id),
];
function pageFromHash() {
  const candidate = window.location.hash.slice(1);
  return availablePages.includes(candidate) ? candidate : 'home';
}

function App() {
  const [state, setState] = useState(initialState);
  const [authenticated, setAuthenticated] = useState(false);
  const [page, setPage] = useState(pageFromHash);
  const [visited, setVisited] = useState(() => [page]);
  const activePages = visited.includes(page) ? visited : [...visited, page];
  if (activePages !== visited) setVisited(activePages);
  const syncPage = useEffectEvent(() => setPage(pageFromHash()));
  useEffect(() => {
    const onHash = () => syncPage();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [selected, setSelected] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pending = useRef(null);
  const timer = useRef(null);
  const busyRef = useRef(false);
  const profile =
    state.profiles.find((item) => item.id === selected) || state.profiles[0];

  const refresh = async () => setState(await api('state'));
  const notify = (message) => {
    setNotice(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(''), 5000);
  };
  const open = (value) => {
    setError('');
    setDialog(value);
  };
  const close = () => {
    if (!busyRef.current) {
      setDialog(null);
      setError('');
      pending.current = null;
    }
  };
  const protectedAction = (action) => {
    if (authenticated) return action();
    pending.current = action;
    open({ type: 'login' });
  };
  const navigate = (next) => {
    window.location.hash = next;
    setPage(next);
    setMobileOpen(false);
  };
  const run = async (task, inDialog = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (failure) {
      if (inDialog) setError(failure.message);
      else notify(failure.message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const reportError = useEffectEvent(notify);
  useEffect(() => {
    const controller = new AbortController();
    api('state', { signal: controller.signal })
      .then((current) => {
        setState(current);
        setAuthenticated(true);
      })
      .catch((error) => {
        if (!controller.signal.aborted && error.status !== 401)
          reportError(error.message);
      });
    return () => {
      controller.abort();
      clearTimeout(timer.current);
    };
  }, []);

  const launch = (kind, activeProfile, node, stage) =>
    run(async () => {
      const terminal = await api('terminal', {
        method: 'POST',
        body: { kind, profile: activeProfile.id, node, stage },
      });
      setState((previous) => ({ ...previous, terminal }));
      setSelected(activeProfile.id);
      if (kind === 'ssh') navigate('workspace');
    });
  const openModel = () => protectedAction(() => open({ type: 'model' }));
  const openProfile = (item) =>
    protectedAction(() => open({ type: 'profile', profile: item }));
  const onExit = (id) =>
    setState((previous) =>
      previous.terminal?.id === id
        ? { ...previous, terminal: { ...previous.terminal, running: false } }
        : previous,
    );
  const stop = () =>
    run(async () => {
      await api('terminal/' + state.terminal.id + '/stop', { method: 'POST' });
      onExit(state.terminal.id);
    });
  const signIn = async (event) => {
    event.preventDefault();
    const token = new FormData(event.currentTarget).get('token');
    let unlocked;
    await run(async () => {
      await api('login', { method: 'POST', body: { token } });
      unlocked = await api('state');
      setState(unlocked);
      setAuthenticated(true);
      setDialog(null);
      notify('工作区访问已解锁');
    }, true);
    if (unlocked) {
      const next = pending.current;
      pending.current = null;
      next?.(unlocked);
    }
  };
  const startAfterLogin = (unlocked) => {
    const current = unlocked || state;
    const active =
      current.profiles.find((item) => item.id === selected) ||
      current.profiles[0];
    if (!current.hasKey) return open({ type: 'model' });
    if (!active) return open({ type: 'profile' });
    return launch('agent', active, undefined, page);
  };

  return (
    <div className="app-shell">
      {mobileOpen && (
        <button
          className="mobile-scrim"
          aria-label="关闭导航"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <a className="skip-link" href="#workspace-main">
        跳到主内容
      </a>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-inner">
            <button className="brand" onClick={() => navigate('home')}>
              <span className="brand-mark">
                <TerminalIcon size={21} strokeWidth={2.2} />
              </span>
              <strong>
                CPD Agent <span>Dev Platform</span>
              </strong>
            </button>
            <nav
              id="workspace-nav"
              className={mobileOpen ? 'mobile-open' : ''}
              aria-label="工作区导航"
            >
              {NAV.map(([id, label, Icon]) => (
                <button
                  key={id}
                  className={
                    page === id ||
                    (id === 'workspace' &&
                      STAGES.some((stage) => stage.id === page))
                      ? 'nav-item active'
                      : 'nav-item'
                  }
                  aria-current={page === id ? 'page' : undefined}
                  onClick={() => navigate(id)}
                >
                  <Icon size={16} />
                  {label}
                </button>
              ))}
            </nav>
            <div className="top-actions">
              {state.profiles.length > 0 ? (
                <label className="profile-selector">
                  <Network size={15} />
                  <select
                    aria-label="当前环境"
                    value={profile?.id || ''}
                    onChange={(event) =>
                      setSelected(Number(event.target.value))
                    }
                  >
                    {state.profiles.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={13} />
                </label>
              ) : (
                <Button onClick={() => navigate('profiles')}>
                  <Network size={15} />
                  选择环境
                  <ChevronDown size={13} />
                </Button>
              )}
              <span className="top-divider" />
              <button
                className="avatar"
                aria-label={authenticated ? '工作区已解锁' : '解锁工作区'}
                title={authenticated ? '工作区已解锁' : '解锁工作区'}
                onClick={() =>
                  authenticated
                    ? notify('工作区已解锁')
                    : open({ type: 'login' })
                }
              >
                {authenticated ? (
                  <Check size={16} />
                ) : (
                  <LockKeyhole size={15} />
                )}
              </button>
            </div>
            <button
              className="icon-button mobile-menu"
              aria-label={mobileOpen ? '关闭导航菜单' : '打开导航'}
              aria-expanded={mobileOpen}
              aria-controls="workspace-nav"
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              <Menu size={21} />
            </button>
          </div>
        </header>
        <main id="workspace-main" className="main-content">
          {activePages.includes('home') ? (
            <Activity mode={page === 'home' ? 'visible' : 'hidden'}>
              <Home navigate={navigate} />
            </Activity>
          ) : null}
          {activePages
            .filter(
              (id) =>
                id === 'workspace' || STAGES.some((stage) => stage.id === id),
            )
            .map((id) => (
              <Activity key={id} mode={page === id ? 'visible' : 'hidden'}>
                <WorkflowPage
                  key={profile?.id || 'no-profile'}
                  page={id}
                  profile={profile}
                  authenticated={authenticated}
                  hasKey={state.hasKey}
                  protect={protectedAction}
                  navigate={navigate}
                  notify={notify}
                  terminalProps={{
                    session: state.terminal,
                    hasKey: state.hasKey,
                    profile,
                    start: () => protectedAction(startAfterLogin),
                    stop,
                    onExit,
                    notify,
                  }}
                />
              </Activity>
            ))}
          {activePages.includes('profiles') ? (
            <Activity mode={page === 'profiles' ? 'visible' : 'hidden'}>
              <ProfilesPage
                profiles={state.profiles}
                profile={profile}
                editProfile={openProfile}
                connect={(item, node) =>
                  state.hasKey ? launch('ssh', item, node) : openModel()
                }
                openWorkspace={(id) => {
                  setSelected(id);
                  navigate('workspace');
                }}
              />
            </Activity>
          ) : null}
          {activePages.includes('docs') ? (
            <Activity mode={page === 'docs' ? 'visible' : 'hidden'}>
              <DocsPage
                authenticated={authenticated}
                protectedAction={protectedAction}
                notify={notify}
              />
            </Activity>
          ) : null}
          {activePages.includes('skills') ? (
            <Activity mode={page === 'skills' ? 'visible' : 'hidden'}>
              <>
                <Heading
                  title="技能库"
                  text="OpenCode 从 skills 目录加载开发工作流。"
                />
                <SkillCards open={(skill) => open({ type: 'skill', skill })} />
                <SkillUpload
                  authenticated={authenticated}
                  protect={protectedAction}
                  notify={notify}
                />
              </>
            </Activity>
          ) : null}
          {activePages.includes('model') ? (
            <Activity mode={page === 'model' ? 'visible' : 'hidden'}>
              <ModelPage state={state} openModel={openModel} />
            </Activity>
          ) : null}
          <footer className="main-footer">
            <span>装备业务一部/软件工程部/BOT&amp;TOP软件开发部 版权所有</span>
            <span>SLES 15 SP7</span>
          </footer>
        </main>
      </div>
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button
            className="icon-button"
            aria-label="关闭提示"
            onClick={() => setNotice('')}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {dialog?.type === 'login' && (
        <Modal
          title="解锁工作区"
          subtitle="输入部署机 data/access-token 中的访问口令。"
          close={close}
        >
          <form className="form" onSubmit={signIn}>
            <Field
              label="工作区访问口令"
              name="token"
              type="password"
              required
              autoFocus
              autoComplete="current-password"
            />
            <div className="form-footer">
              <Button type="button" onClick={close}>
                取消
              </Button>
              <Button kind="primary" disabled={busy}>
                <LockKeyhole size={15} />
                解锁
              </Button>
            </div>
          </form>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
      {dialog?.type === 'model' && (
        <Modal
          title="配置模型服务"
          subtitle="密钥保存在部署机，由 OpenCode 会话读取。"
          close={close}
        >
          <ModelForm
            state={state}
            close={close}
            onSave={(body) =>
              run(async () => {
                await api('model', { method: 'POST', body });
                await refresh();
                setDialog(null);
                notify('模型设置已保存');
              }, true)
            }
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
      {dialog?.type === 'profile' && (
        <Modal
          title={dialog.profile ? '编辑环境' : '新建环境'}
          subtitle="配置上位机、项目路径和下位机 SSH 信息。"
          close={close}
        >
          <ProfileForm
            profile={dialog.profile}
            close={close}
            onSave={(body) =>
              run(async () => {
                const result = await api('profiles', { method: 'POST', body });
                await refresh();
                setSelected(result.id);
                setDialog(null);
                notify('环境已保存');
              }, true)
            }
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
      {dialog?.type === 'skill' && (
        <Modal title={dialog.skill.name} close={close}>
          <div className="skill-detail">
            <IconTile icon={dialog.skill.icon} color={dialog.skill.color} />
            <p>{dialog.skill.detail}</p>
            <code>{dialog.skill.path}</code>
          </div>
        </Modal>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
