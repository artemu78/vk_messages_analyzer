importScripts('history-cache.js');
let historyQueue = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    message?.type !== 'cache-history' ||
    !sender.url ||
    new URL(sender.url).origin !== 'https://vk.ru'
  )
    return;
  historyQueue = historyQueue
    .catch(() => {})
    .then(async () => {
      const { historyCache = {} } =
        await chrome.storage.local.get('historyCache');
      await chrome.storage.local.set({
        historyCache: mergeHistory(historyCache, message.items),
      });
    });
  historyQueue.then(
    () => respond({ ok: true }),
    () => respond({ error: 'History cache unavailable' }),
  );
  return true;
});

function conversationSource(sender) {
  if (!sender.url) return null;
  try {
    const url = new URL(sender.url);
    const live = url.origin === 'https://vk.ru';
    if (!live && url.origin !== 'http://127.0.0.1:8787') return null;
    if (!/^\/im\/convo\/\d+\/?$/.test(url.pathname)) return null;
    return live;
  } catch {
    return null;
  }
}

async function backendConfig(live) {
  if (!live) return { origin: 'http://127.0.0.1:8787' };
  const response = await fetch(
    chrome.runtime.getURL('aws-config.local.json'),
  ).catch(() => null);
  if (!response?.ok) throw new Error('Extension is not configured for AWS.');
  const { origin, token } = await response.json();
  const parsedOrigin = new URL(origin);
  if (
    parsedOrigin.origin !== origin ||
    !/^https:\/\/[a-z0-9]+\.lambda-url\.[a-z0-9-]+\.on\.aws$/.test(origin) ||
    typeof token !== 'string' ||
    !token
  ) {
    throw new Error('Invalid AWS extension configuration.');
  }
  return { origin, token };
}

async function backendRequest(path, live, options, timeoutMs) {
  const config = await backendConfig(live);
  const headers = { ...options.headers };
  if (config.token) headers.Authorization = `Bearer ${config.token}`;
  return fetch(new URL(path, config.origin), {
    ...options,
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function generate(message, live) {
  try {
    const response = await backendRequest(
      '/api/generate',
      live,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message.request),
      },
      24000,
    );
    return response.json();
  } catch (error) {
    if (error.message === 'Extension is not configured for AWS.') {
      return { error: 'Расширение не настроено для AWS.' };
    }
    throw error;
  }
}

async function getVersion(live) {
  try {
    const response = await backendRequest(
      '/api/version',
      live,
      { method: 'GET' },
      6000,
    );
    const result = await response.json();
    if (
      !response.ok ||
      typeof result?.version !== 'string' ||
      !result.version
    ) {
      return { error: 'Не удалось получить версию сервера.' };
    }
    return { serverVersion: result.version };
  } catch {
    return { error: 'Не удалось получить версию сервера.' };
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!['generate', 'get-version'].includes(message?.type)) return;
  const live = conversationSource(sender);
  if (live === null) return;
  const request =
    message.type === 'get-version' ? getVersion(live) : generate(message, live);
  request.then(respond).catch((error) =>
    respond({
      error:
        error.name === 'TimeoutError'
          ? 'Истекло время ожидания. Повторите запрос.'
          : 'Не удалось подготовить ответ. Повторите запрос.',
    }),
  );
  return true;
});
