import { lazy, Suspense, useId } from 'react';
import {
  ArrowUpRight,
  Box,
  Braces,
  FileText,
  Play,
  Square,
  Terminal as TerminalIcon,
} from 'lucide-react';
import { Button, DeleteButton, IconTile, Status } from './ui';

const TerminalView = lazy(() => import('./TerminalView'));
const terminalFallback = (
  <div className="terminal-mount terminal-loading" role="status">
    正在加载终端…
  </div>
);
const SKILLS = [
  {
    name: 'WD2MD v1.2',
    text: '将 Word 拆包、按图分流并发布 Markdown 交付包。',
    icon: FileText,
    color: 'blue',
    path: 'skills/wd2md/SKILL.md',
    detail:
      'Word 转 Markdown 节点的新建工作流默认使用此技能。按阶段 1 体检报告完成图像检查和打标，再复核阶段 2 的 Markdown、PlantUML 与术语。',
  },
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

export function TerminalPanel({
  session,
  profile,
  hasKey,
  start,
  stop,
  onExit,
  notify,
}) {
  const ready = Boolean(profile && hasKey);
  const titleId = useId();
  return (
    <section className="terminal-panel app-frame" aria-labelledby={titleId}>
      <div className="terminal-top">
        <div>
          <TerminalIcon size={17} />
          <h2 id={titleId}>
            {session?.kind === 'ssh' ? session.label : 'OpenCode 终端'}
          </h2>
        </div>
        <Status ready={session?.running}>
          {session?.running ? '会话运行中' : '会话未运行'}
        </Status>
      </div>
      {session ? (
        <Suspense fallback={terminalFallback}>
          <TerminalView
            sessionId={session.id}
            onExit={onExit}
            notify={notify}
          />
        </Suspense>
      ) : (
        <div className="terminal-empty" data-enter>
          <div className="terminal-idle-label">
            <TerminalIcon size={16} /> 等待启动会话
          </div>
          <p>
            {ready
              ? '在当前环境的项目目录中启动 OpenCode。'
              : '启动前，请配置 ModelGate 和上下位机环境。'}
          </p>
          <Button kind="primary" onClick={start}>
            <Play size={14} />
            启动会话
          </Button>
        </div>
      )}
      <div className="terminal-footer">
        <span>{profile ? profile.name : '未选择环境'}</span>
        {session?.running ? (
          <Button onClick={stop}>
            <Square size={13} />
            结束会话
          </Button>
        ) : session ? (
          <Button onClick={start}>
            <Play size={13} />
            重新启动
          </Button>
        ) : (
          <span>OpenCode TUI</span>
        )}
      </div>
    </section>
  );
}

export function SkillCards({ open, available, onDelete }) {
  return (
    <div className="skill-grid">
      {SKILLS.filter(
        (skill) => !available || available.has(skill.path.split('/')[1]),
      ).map((skill) => {
        const name = skill.path.split('/')[1];
        return (
          <div className="skill-row" key={name}>
            <button className="skill-card" onClick={() => open(skill)}>
              <IconTile icon={skill.icon} color={skill.color} />
              <ArrowUpRight size={16} className="skill-arrow" />
              <strong>{skill.name}</strong>
              <span>{skill.text}</span>
            </button>
            {name !== 'wd2md' && onDelete ? (
              <DeleteButton
                label={'删除技能：' + skill.name}
                detail="此技能会从平台技能库和节点选择中移除。"
                onDelete={() => onDelete(name)}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
