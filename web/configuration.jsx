import { Dropdown } from './Dropdown';
import { useState } from 'react';
import { Cpu, Plus, X } from 'lucide-react';
import { Button, Field, IconTile, Status } from './ui';

const blankHost = (name = '') => ({
  name,
  address: '',
  username: '',
  port: 22,
});
const blankProfile = () => ({
  name: '',
  upper: { ...blankHost('上位机'), local: true },
  lowers: [blankHost('下位机 01')],
  cpdPath: '',
  testPath: '',
});

export function ModelForm({ source, onSave, close }) {
  const id = source?.id || 'new';
  const [name, setName] = useState(source?.name || '');
  const builtin = id === 'starmind';
  const [key, setKey] = useState('');
  const [authMode, setAuthMode] = useState(source?.authMode || 'apiKey');
  const [baseURL, setBaseURL] = useState(source?.baseURL || '');
  const [model, setModel] = useState(source?.model || '');
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ id, name, key: authMode === 'apiKey' ? key : '', authMode, baseURL, model });
      }}
      className="form"
    >
      <div className="provider-box">
        <IconTile icon={Cpu} />
        <div>
          <strong>{source?.name || '新模型源'}</strong>
          <small>OpenAI-compatible · Chat Completions</small>
        </div>
        <Status ready={source?.ready}>
          {source?.ready ? '已配置' : '待配置'}
        </Status>
      </div>
      <Field
        label="API 地址"
        type="url"
        required
        value={baseURL}
        onChange={(event) => setBaseURL(event.target.value)}
      />
      {!builtin ? (
        <Field
          label="模型源名称"
          value={name}
          required
          onChange={(event) => setName(event.target.value)}
        />
      ) : null}
      {builtin ? (
        <label className="field">
          <span>默认模型</span>
          <Dropdown
            label="默认模型"
            value={model}
            onValueChange={setModel}
            items={['GLM5.3-Flash', 'deepseek', 'any'].map((value) => ({
              value,
              text: value,
            }))}
          />
        </label>
      ) : (
        <Field
          label="模型 ID"
          value={model}
          required
          onChange={(event) => setModel(event.target.value)}
        />
      )}
      <div className="field">
        <span>认证方式</span>
        <Dropdown label="认证方式" value={authMode} onValueChange={setAuthMode} items={[
          { value: 'none', text: '无需认证' },
          { value: 'apiKey', text: 'API Key' },
        ]} />
      </div>
      {authMode === 'apiKey' ? (
        <Field
          label="API Key"
          type="password"
          autoComplete="off"
          required={!source?.hasKey}
          value={key}
          placeholder={
            source?.hasKey ? '留空以沿用已保存的密钥' : '输入公司内部 API Key'
          }
          onChange={(event) => setKey(event.target.value)}
        />
      ) : null}
      <div className="form-footer">
        <Button type="button" onClick={close}>
          取消
        </Button>
        <Button kind="primary" type="submit">
          保存设置
        </Button>
      </div>
    </form>
  );
}

function HostFields({ host, onChange }) {
  const field = (name) => (event) =>
    onChange({ ...host, [name]: event.target.value });
  return (
    <div className="host-fields">
      <Field
        label="显示名称"
        value={host.name}
        onChange={field('name')}
        required
        maxLength={80}
      />
      {!host.local && (
        <>
          <Field
            label="SSH 地址"
            value={host.address ?? ''}
            onChange={field('address')}
            placeholder="192.168.1.20"
            required
          />
          <Field
            label="SSH 用户名"
            value={host.username ?? ''}
            onChange={field('username')}
            required
          />
          <Field
            label="SSH 端口"
            type="number"
            min="1"
            max="65535"
            value={host.port ?? 22}
            onChange={field('port')}
            required
          />
        </>
      )}
    </div>
  );
}

export function ProfileForm({ profile, onSave, close }) {
  const [draft, setDraft] = useState(profile || blankProfile);
  const update = (name, value) =>
    setDraft((previous) => ({ ...previous, [name]: value }));
  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft);
      }}
    >
      <Field
        label="环境名称"
        value={draft.name}
        onChange={(event) => update('name', event.target.value)}
        placeholder="例如 CPD 本地联调"
        maxLength={80}
        required
      />
      <fieldset>
        <legend>上位机</legend>
        <label className="check-field">
          <input
            type="checkbox"
            checked={draft.upper.local}
            onChange={(event) =>
              update('upper', { ...draft.upper, local: event.target.checked })
            }
          />
          使用平台部署机
        </label>
        <HostFields
          host={draft.upper}
          onChange={(upper) => update('upper', upper)}
        />
        <Field
          label="CPD 项目绝对路径"
          value={draft.cpdPath}
          onChange={(event) => update('cpdPath', event.target.value)}
          placeholder="/opt/cpd"
          required
        />
        <Field
          label="测试项目绝对路径"
          value={draft.testPath}
          onChange={(event) => update('testPath', event.target.value)}
          placeholder="/opt/cpd-tests"
          required
        />
      </fieldset>
      <fieldset>
        <legend>下位机 · {draft.lowers.length} / 10</legend>
        {draft.lowers.map((host, index) => (
          <div className="lower-host" key={index}>
            <HostFields
              host={host}
              onChange={(next) =>
                update(
                  'lowers',
                  draft.lowers.map((item, i) => (i === index ? next : item)),
                )
              }
            />
            {draft.lowers.length > 1 && (
              <button
                type="button"
                className="icon-button"
                aria-label={'移除下位机 ' + (index + 1)}
                onClick={() =>
                  update(
                    'lowers',
                    draft.lowers.filter((_, i) => i !== index),
                  )
                }
              >
                <X size={17} />
              </button>
            )}
          </div>
        ))}
        <Button
          type="button"
          disabled={draft.lowers.length >= 10}
          onClick={() =>
            update('lowers', [
              ...draft.lowers,
              blankHost(
                '下位机 ' + String(draft.lowers.length + 1).padStart(2, '0'),
              ),
            ])
          }
        >
          <Plus size={15} />
          添加下位机
        </Button>
      </fieldset>
      <div className="form-footer">
        <Button type="button" onClick={close}>
          取消
        </Button>
        <Button type="submit" kind="primary">
          保存环境
        </Button>
      </div>
    </form>
  );
}
