import { demoAsset, demoResponse } from './demo';

let demoEnabled = false;
export function setDemoMode(enabled) {
  demoEnabled = enabled;
}

export function assetUrl(path, demo = demoEnabled) {
  return demo ? demoAsset(path) : '/api/' + path;
}

export async function api(path, options = {}) {
  const { body, raw, ...rest } = options;
  if (demoEnabled) {
    if (rest.method && rest.method !== 'GET') {
      throw new Error('演示模式只读取示例数据。关闭演示模式后可进行实际操作。');
    }
    return demoResponse(path);
  }
  const response = await fetch('/api/' + path, {
    ...rest,
    ...(body !== undefined
      ? {
          body: raw ? body : JSON.stringify(body),
          headers: raw ? undefined : { 'Content-Type': 'application/json' },
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(data.error || '请求失败'), {
      status: response.status,
    });
  return data;
}
