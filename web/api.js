export async function api(path, options = {}) {
  const { body, raw, ...rest } = options;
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
