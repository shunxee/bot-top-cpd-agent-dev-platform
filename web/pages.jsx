import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  Cpu,
  FileText,
  Folder,
  Network,
  Plus,
  Server,
  Settings2,
  Terminal as TerminalIcon,
  Upload,
} from 'lucide-react';
import { api, assetUrl } from './api';
import { Button, DeleteButton, Heading, IconTile, Status } from './ui';

export function ProfilesPage({
  profiles,
  profile,
  editProfile,
  deleteProfile,
  connect,
  openWorkspace,
}) {
  return (
    <>
      <Heading
        level={2}
        title="环境配置"
        text="为每套环境管理上位机、下位机和本地项目路径。"
      >
        <Button kind="primary" onClick={() => editProfile()}>
          <Plus size={17} />
          新建环境
        </Button>
      </Heading>
      {profiles.length === 0 ? (
        <div className="panel empty-state">
          <IconTile icon={Network} color="blue" />
          <h2>还没有环境配置</h2>
          <p>添加一台上位机和 1–10 台下位机，开始配置 CPD 联调环境。</p>
          <Button kind="primary" onClick={() => editProfile()}>
            <Plus size={16} />
            新建环境
          </Button>
        </div>
      ) : (
        <div className="profile-grid">
          {profiles.map((item) => (
            <section className="panel profile-card" key={item.id}>
              <div className="panel-header">
                <div className="panel-title">
                  <Network size={19} />
                  <h2>{item.name}</h2>
                </div>
                <div className="flow-actions">
                  <Button onClick={() => editProfile(item)}>编辑</Button>
                  <DeleteButton
                    label={'删除环境配置：' + item.name}
                    detail="删除后将从环境列表移除。项目目录和历史工作流文件会保留。"
                    onDelete={() => deleteProfile(item)}
                  />
                </div>
              </div>
              <div className="profile-body">
                {[item.upper, ...item.lowers].map((host, index) => (
                  <div className="host-row" key={index}>
                    <IconTile
                      icon={Server}
                      color={index === 0 ? 'green' : 'blue'}
                    />
                    <div>
                      <strong>{host.name}</strong>
                      <small>
                        {index === 0 ? '上位机' : '下位机'} ·{' '}
                        {host.local
                          ? '部署机'
                          : host.username +
                            '@' +
                            host.address +
                            ':' +
                            host.port}
                      </small>
                    </div>
                    {!host.local && (
                      <Button onClick={() => connect(item, index - 1)}>
                        <TerminalIcon size={14} />
                        SSH
                      </Button>
                    )}
                  </div>
                ))}
                <div className="paths">
                  <span>
                    <Folder size={14} />
                    CPD 项目
                  </span>
                  <code>{item.cpdPath}</code>
                  <span>
                    <Folder size={14} />
                    测试项目
                  </span>
                  <code>{item.testPath}</code>
                </div>
                <Button
                  kind={item.id === profile?.id ? 'secondary' : 'primary'}
                  onClick={() => openWorkspace(item.id)}
                >
                  {item.id === profile?.id ? '打开工作台' : '设为当前环境'}
                  <ArrowRight size={15} />
                </Button>
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

export function DocsPage({ authenticated, protectedAction, notify }) {
  const [docs, setDocs] = useState([]);
  const [busy, setBusy] = useState(false);
  const upload = useRef(null);
  const reportError = useEffectEvent(notify);

  useEffect(() => {
    if (!authenticated) return;
    const controller = new AbortController();
    api('docs', { signal: controller.signal })
      .then(setDocs)
      .catch((error) => {
        if (!controller.signal.aborted) reportError(error.message);
      });
    return () => controller.abort();
  }, [authenticated]);

  const requestUpload = () => protectedAction(() => upload.current?.click());
  const uploadDocs = async (files) => {
    setBusy(true);
    const failures = [];
    try {
      for (const file of files) {
        try {
          await api('docs/' + encodeURIComponent(file.name), {
            method: 'PUT',
            raw: true,
            body: file,
          });
        } catch (error) {
          failures.push(file.name + '：' + error.message);
        }
      }
      setDocs(await api('docs'));
      notify(failures.length ? failures.join(' · ') : '文档上传完成');
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Heading
        title="项目文档"
        text="上传设计文档和补充资料，供 CPD Agent 在工作区中读取。"
      >
        <Button kind="primary" onClick={requestUpload} disabled={busy}>
          <Upload size={16} />
          上传文档
        </Button>
      </Heading>
      <input
        ref={upload}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files);
          event.target.value = '';
          if (files.length) uploadDocs(files);
        }}
      />
      {docs.length === 0 ? (
        <div className="panel empty-state">
          <IconTile icon={Folder} color="blue" />
          <h2>项目文档</h2>
          <p>
            {authenticated
              ? '上传文件到 docs 目录，单个文件最大 20 MB。'
              : '解锁工作区后可查看和上传文档。'}
          </p>
          <Button onClick={requestUpload} disabled={busy}>
            <Upload size={15} />
            上传文档
          </Button>
        </div>
      ) : (
        <section className="panel docs-list">
          {docs.map((file) => (
            <div className="host-row" key={file.name}>
              <IconTile icon={FileText} color="blue" />
              <div>
                <strong>{file.name}</strong>
                <small>{file.size.toLocaleString()} B</small>
              </div>
              <a
                className="button secondary"
                href={assetUrl('docs/' + encodeURIComponent(file.name))}
                download
              >
                <ArrowDownToLine size={15} />
                下载
              </a>
              <DeleteButton
                label={'删除文档：' + file.name}
                detail="此操作会删除文档库中的文件。"
                disabled={busy}
                onDelete={async () => {
                  await api('docs/' + encodeURIComponent(file.name), {
                    method: 'DELETE',
                  });
                  setDocs((current) =>
                    current.filter((item) => item.name !== file.name),
                  );
                  notify('文档已删除');
                }}
              />
            </div>
          ))}
        </section>
      )}
    </>
  );
}

export function ModelPage({ state, openModel, activateModel }) {
  return (
    <>
      <Heading
        level={2}
        title="模型配置"
        text="保存多个 OpenAI 兼容模型源，选择后供下一次 Agent 运行使用。"
      >
        <Button kind="primary" onClick={() => openModel()}>
          <Plus size={16} />
          新增模型源
        </Button>
      </Heading>
      <div className="model-source-grid">
        {(state.sources || []).map((source) => (
          <section key={source.id} className="panel model-summary">
            <div className="provider-box">
              <IconTile icon={Cpu} />
              <div>
                <strong>{source.name}</strong>
                <small>{source.model}</small>
              </div>
              <Status ready={source.id === state.activeSource}>
                {source.id === state.activeSource
                  ? '当前使用'
                  : source.ready
                    ? '已配置'
                    : '待配置'}
              </Status>
            </div>
            <dl>
              <dt>API 地址</dt>
              <dd>{source.baseURL}</dd>
              <dt>认证方式</dt>
              <dd>{source.authMode === 'none' ? '无需认证' : 'API Key'}</dd>
            </dl>
            <div className="flow-actions model-source-actions">
              <Button onClick={() => openModel(source)}>
                <Settings2 size={15} />
                编辑设置
              </Button>
              {source.id !== state.activeSource ? (
                <Button
                  kind="primary"
                  disabled={!source.ready}
                  onClick={() => activateModel(source.id)}
                >
                  设为当前模型源
                </Button>
              ) : null}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
