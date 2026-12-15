import {
  Activity,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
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
  X,
} from 'lucide-react';
import { Dropdown } from './Dropdown';
import { api, setDemoMode } from './api';
import { demoState } from './demo';
import { ModelForm, ProfileForm } from './configuration';
import { TerminalPanel } from './dashboard';
import { Home, WorkflowPage, SkillUpload } from './workflow';
import { STAGES } from './stages';
import { DocsPage, ModelPage, ProfilesPage } from './pages';
import { Button, Field, Heading, IconTile, Modal, Switch } from './ui';
import './styles.css';

const MODEL_URL = 'http://models.sicarrier.com/v1';
const NAV = [
  ['home', '主页', HomeIcon],
  ['workspace', '开发工作台', LayoutDashboard],
  ['docs', '项目文档', Folder],
  ['skills', '技能库', Layers3],
  ['settings', '设置', Settings2],
];

const initialState = {
  profiles: [],
  terminal: null,
  modelReady: false,
  model: 'GLM5.3-Flash',
  baseURL: MODEL_URL,
  engineReady: false,
};

const availablePages = [
  ...NAV.map(([id]) => id),
  ...STAGES.map(({ id }) => id),
];
const settingsSections = ['profiles', 'model'];

function pageFromRoute(route) {
  if (route === 'release') return 'develop';
  if (settingsSections.includes(route)) return 'settings';
  return availablePages.includes(route) ? route : 'home';
}

function WorkspaceNavigation({ active, current, navigate }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const go = (page) => { setOpen(false); navigate(page); };
  return (
    <div className="workspace-navigation" data-active={active}
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setOpen(true); }}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse') setOpen(false); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(false);
        trigger.current?.focus();
      }}>
      <div className="workspace-nav-control">
        <button className={active ? 'nav-item active' : 'nav-item'}
          aria-current={current === 'workspace' ? 'page' : undefined} onClick={() => go('workspace')}>
          <LayoutDashboard size={16} /> 开发工作台
        </button>
        <button ref={trigger} type="button" className="workspace-menu-trigger"
          aria-label="工作台节点" aria-expanded={open} aria-controls="workspace-stages"
          onClick={() => setOpen(!open)}><ChevronDown size={14} /></button>
      </div>
      <div className="workspace-menu" id="workspace-stages" hidden={!open}>
        {STAGES.map(({ id, name, icon: Icon }) => (
          <button key={id} type="button" className="select-item"
            aria-current={current === id ? 'page' : undefined} onClick={() => go(id)}>
            <Icon size={16} /> {name}
          </button>
        ))}
      </div>
    </div>
  );
}

function App() {
  const [actualState, setState] = useState(initialState);
  const [actualAuthenticated, setAuthenticated] = useState(false);
  const [demo, setDemo] = useState(false);
  const state = demo ? demoState : actualState;
  const authenticated = demo || actualAuthenticated;
  const [route, setRoute] = useState(() => window.location.hash.slice(1));
  const page = pageFromRoute(route);
  const [visited, setVisited] = useState(() => [page]);
  const activePages = visited.includes(page) ? visited : [...visited, page];
  if (activePages !== visited) setVisited(activePages);
  useEffect(() => {
    const onHash = () => setRoute(window.location.hash.slice(1));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    if (route === 'settings') window.scrollTo(0, 0);
    if (settingsSections.includes(route)) document.getElementById(route)?.scrollIntoView();
  }, [route]);
  const [realSelected, selectReal] = useState(null);
  const [demoSelected, selectDemo] = useState(null);
  const selected = demo ? demoSelected : realSelected;
  const setSelected = demo ? selectDemo : selectReal;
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
    setRoute(next);
    if (next === route && settingsSections.includes(next)) {
      document.getElementById(next)?.scrollIntoView();
    }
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

  const launchSsh = (activeProfile, node) =>
    run(async () => {
      if (state.terminal?.running) {
        open({ type: 'ssh' });
        return;
      }
      const terminal = await api('terminal', {
        method: 'POST',
        body: { kind: 'ssh', profile: activeProfile.id, node },
      });
      setState((previous) => ({ ...previous, terminal }));
      setSelected(activeProfile.id);
      open({ type: 'ssh' });
    });
  const openModel = (source) =>
    protectedAction(() => open({ type: 'model', source }));
  const activateModel = (id) =>
    run(async () => {
      await api('model/active', { method: 'POST', body: { id } });
      await refresh();
      notify('模型源已切换');
    });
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
              <strong>
                CPD Dev <span>Agent Platform</span>
              </strong>
            </button>
            <nav
              id="workspace-nav"
              className={mobileOpen ? 'mobile-open' : ''}
              aria-label="工作区导航"
            >
              {NAV.map(([id, label, Icon]) =>
                id === 'workspace' ? (
                  <WorkspaceNavigation
                    key={id}
                    active={
                      page === id || STAGES.some((stage) => stage.id === page)
                    }
                    current={page}
                    navigate={navigate}
                  />
                ) : (
                  <button
                    key={id}
                    className={page === id ? 'nav-item active' : 'nav-item'}
                    aria-current={page === id ? 'page' : undefined}
                    onClick={() => navigate(id)}
                  >
                    <Icon size={16} />
                    {label}
                  </button>
                ),
              )}
            </nav>
            <div className="top-actions">
              {state.profiles.length > 0 ? (
                <Dropdown
                  label="当前环境"
                  value={String(profile.id)}
                  icon={Network}
                  onValueChange={(value) => setSelected(Number(value))}
                  items={state.profiles.map((item) => ({
                    value: String(item.id),
                    text: item.name,
                  }))}
                />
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
                  demo={demo}
                  profile={profile}
                  authenticated={authenticated}
                  modelReady={state.modelReady && !demo}
                  protect={protectedAction}
                  navigate={navigate}
                  notify={notify}
                />
              </Activity>
            ))}
          {activePages.includes('settings') ? (
            <Activity mode={page === 'settings' ? 'visible' : 'hidden'}>
              <Heading title="设置" text="管理联调环境和模型源。">
                <Switch checked={demo} onCheckedChange={(enabled) => {
                  setDemoMode(enabled);
                  setDemo(enabled);
                  setDialog(null);
                }}>演示模式</Switch>
              </Heading>
              {demo ? <p className="demo-notice" role="status">演示模式已开启。当前显示本地示例，实际配置和服务操作已隔离。</p> : null}
              <div className="settings-sections">
                <section id="profiles" className="panel settings-card" aria-label="环境配置">
                  <ProfilesPage
                    profiles={state.profiles}
                    profile={profile}
                    editProfile={openProfile}
                    deleteProfile={async (item) => {
                      await api('profiles/' + item.id, { method: 'DELETE' });
                      setState((previous) => ({
                        ...previous,
                        profiles: previous.profiles.filter(
                          (value) => value.id !== item.id,
                        ),
                      }));
                      if (selected === item.id) setSelected(null);
                      notify('环境配置已删除');
                    }}
                    connect={launchSsh}
                    openWorkspace={(id) => {
                      setSelected(id);
                      navigate('workspace');
                    }}
                  />
                </section>
                <section id="model" className="panel settings-card" aria-label="模型配置">
                  <ModelPage state={state} openModel={openModel} activateModel={activateModel} />
                </section>
              </div>
            </Activity>
          ) : null}
          {activePages.includes('docs') ? (
            <Activity mode={page === 'docs' ? 'visible' : 'hidden'}>
              <DocsPage key={String(demo)}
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
                <SkillUpload key={String(demo)}
                  openSkill={(skill) => open({ type: 'skill', skill })}
                  authenticated={authenticated}
                  protect={protectedAction}
                  notify={notify}
                />
              </>
            </Activity>
          ) : null}
        </main>
        <footer className="main-footer">
          © 装备业务一部/软件工程部/BOT&amp;TOP软件开发部 版权所有
        </footer>
      </div>
      {demo && page !== 'settings' ? <span className="demo-indicator">演示模式</span> : null}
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
      {dialog?.type === 'ssh' && state.terminal ? (
        <Modal wide title="SSH 联调" close={close}>
          <TerminalPanel
            session={state.terminal}
            profile={profile}
            stop={stop}
            onExit={onExit}
            notify={notify}
          />
        </Modal>
      ) : null}
      {dialog?.type === 'model' && (
        <Modal
          title="配置模型服务"
          subtitle="密钥保存在部署机，由 OpenCode 会话读取。"
          close={close}
        >
          <ModelForm
            source={dialog.source}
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
