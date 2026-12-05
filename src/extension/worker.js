importScripts('history-cache.js');
let historyQueue = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'cache-history' || !sender.url || new URL(sender.url).origin !== 'https://vk.ru') return;
  historyQueue = historyQueue.catch(() => {}).then(async () => {
    const {historyCache = {}} = await chrome.storage.local.get('historyCache');
    await chrome.storage.local.set({historyCache: mergeHistory(historyCache, message.items)});
  });
  historyQueue.then(() => respond({ok: true}), () => respond({error: 'History cache unavailable'}));
  return true;
});

async function generate(message, live) {
  let url = 'http://127.0.0.1:8787/api/generate';
  const headers = {'Content-Type': 'application/json'};
  if (live) {
    const config = await fetch(chrome.runtime.getURL('aws-config.local.json')).catch(() => null);
    if (!config?.ok) return {error: 'Расширение не настроено для AWS.'};
    const {origin, token} = await config.json();
    url = new URL('/api/generate', origin);
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(message.request),
    signal: AbortSignal.timeout(24000)
  });
  return response.json();
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'generate' || !sender.url) return;
  const url = new URL(sender.url);
  const live = url.origin === 'https://vk.ru';
  if (!live && url.origin !== 'http://127.0.0.1:8787') return;
  if (!/^\/im\/convo\/\d+\/?$/.test(url.pathname)) return;
  generate(message, live).then(respond).catch(error => respond({error: error.name === 'TimeoutError'
    ? 'Истекло время ожидания. Повторите запрос.'
    : 'Не удалось подготовить ответ. Повторите запрос.'}));
  return true;
});
