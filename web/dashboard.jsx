import { lazy, Suspense } from 'react';
import {
  ArrowRight, ArrowUpRight, Box, Braces, Check, ChevronRight, FileText,
  KeyRound, Network, Play, Plus, Square, Terminal as TerminalIcon,
} from 'lucide-react';
import { Button, Heading, IconTile, Status } from './ui';

const TerminalView = lazy(() => import('./TerminalView'));
const terminalFallback = (
  <div className="terminal-mount terminal-loading" role="status">
    正在加载终端…
  </div>
);
const SKILLS = [
  {
    name: 'SDFS2 文档转 Markdown',
    text: '整理软件设计文档，提取结构化上下文。',
    icon: FileText,
    color: 'blue',
    path: 'skills/sdfs2-to-markdown/SKILL.md',
    detail:
      '从用户提供的设计文档提取章节、接口、状态与需求编号。将 Markdown 副本保存到 docs，保留源文件并标记无法确认的内容。',
  },
  {
    name: 'CPD 项目开发',
    text: '基于现有 CPD 项目进行开发和测试。',
    icon: Braces,
    color: 'green',
    path: 'skills/cpd-development/SKILL.md',
    detail:
      '从配置的 CPD 与测试目录读取项目规范和现有实现，按需求做最小改动，并记录实际执行的验证。',
  },
  {
    name: '出包与部署',
    text: '梳理构建产物与上下位机部署步骤。',
    icon: Box,
    color: 'blue',
    path: 'skills/package-deployment/SKILL.md',
    detail:
      '按业务仓库中的构建流程生成产物和校验清单，明确适用节点与回滚步骤。远端操作通过用户确认的 SSH 会话完成。',
  },
];

function TerminalPanel({ session, profile, hasKey, start, stop, onExit, notify }) {
  const ready = Boolean(profile && hasKey);
  return (
    <section className="terminal-panel app-frame" aria-labelledby="terminal-title">
      <div className="terminal-top">
        <div><TerminalIcon size={17} /><h2 id="terminal-title">{session?.kind === 'ssh' ? session.label : 'OpenCode 终端'}</h2></div>
        <Status ready={session?.running}>{session?.running ? '会话运行中' : '会话未运行'}</Status>
      </div>
      {session ? (
        <Suspense fallback={terminalFallback}>
          <TerminalView sessionId={session.id} onExit={onExit} notify={notify} />
        </Suspense>
      ) : (
        <div className="terminal-empty" data-enter>
          <div className="terminal-command"><span>$</span> opencode<i aria-hidden="true" /></div>
          <p>{ready ? '在当前环境的项目目录中启动 OpenCode。' : '启动前，请配置 ModelGate 和上下位机环境。'}</p>
          <Button kind="primary" onClick={start}><Play size={14} />启动会话</Button>
        </div>
      )}
      <div className="terminal-footer">
        <span>{profile ? profile.name : '未选择环境'}</span>
        {session?.running ? (
          <Button onClick={stop}><Square size={13} />结束会话</Button>
        ) : session ? (
          <Button onClick={start}><Play size={13} />重新启动</Button>
        ) : <span>OpenCode TUI</span>}
      </div>
    </section>
  );
}

function SetupPanel({ hasKey, profile, openModel, openProfiles }) {
  const complete = Number(hasKey) + Number(Boolean(profile));
  return (
    <section className="setup-panel" aria-labelledby="setup-title">
      <div className="setup-heading"><h2 id="setup-title">工作区配置</h2><span>{complete} / 2</span></div>
      <div
        className="progress-track"
        role="progressbar"
        aria-label="初始化进度"
        aria-valuenow={complete}
        aria-valuemin={0}
        aria-valuemax={2}
      ><i style={{ width: (complete / 2) * 100 + '%' }} /></div>
      <button className="setup-step" onClick={openModel}>
        <IconTile icon={KeyRound} /><span><strong>模型服务</strong><small>{hasKey ? 'StarMind · 已配置' : '设置 ModelGate API Key'}</small></span>
        {hasKey ? <Check size={17} /> : <ChevronRight size={17} />}
      </button>
      <button className="setup-step" onClick={openProfiles}>
        <IconTile icon={Network} /><span><strong>联调环境</strong><small>{profile ? profile.name : '配置上下位机与项目路径'}</small></span>
        {profile ? <Check size={17} /> : <ChevronRight size={17} />}
      </button>
      {profile ? (
        <dl className="environment-summary">
          <dt>CPD 项目</dt><dd>{profile.cpdPath}</dd>
          <dt>测试项目</dt><dd>{profile.testPath}</dd>
        </dl>
      ) : null}
    </section>
  );
}

export function SkillCards({ open }) {
  return (
    <div className="skill-grid">
      {SKILLS.map((skill) => (
        <button
          className="skill-card"
          key={skill.name}
          onClick={() => open(skill)}
        >
          <IconTile icon={skill.icon} color={skill.color} />
          <ArrowUpRight size={16} className="skill-arrow" />
          <strong>{skill.name}</strong>
          <span>{skill.text}</span>
        </button>
      ))}
    </div>
  );
}

export function Dashboard({
  session,
  hasKey,
  profile,
  openProfile,
  openModel,
  openProfiles,
  openSkill,
  openSkills,
  start,
  stop,
  onExit,
  notify,
}) {
  return (
    <>
      <Heading
        title="开发工作台"
        text="在浏览器中运行 OpenCode，连接上下位机进行 CPD 开发与联调。"
      >
        <Button onClick={openProfile}>
          <Plus size={17} />
          新建环境
        </Button>
      </Heading>
      <div className="work-grid">
        <TerminalPanel
          session={session}
          profile={profile}
          hasKey={hasKey}
          start={start}
          stop={stop}
          onExit={onExit}
          notify={notify}
        />
        <SetupPanel
          hasKey={hasKey}
          profile={profile}
          openModel={openModel}
          openProfiles={openProfiles}
        />
      </div>
      <div className="section-title">
        <div>
          <h2>内置技能</h2>
        </div>
        <button className="text-button" onClick={openSkills}>
          查看技能库
          <ArrowRight size={15} />
        </button>
      </div>
      <SkillCards open={openSkill} />
    </>
  );
}
