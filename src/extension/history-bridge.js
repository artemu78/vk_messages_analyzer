window.addEventListener('message', event => {
  if (event.source !== window || event.origin !== location.origin ||
      event.data?.type !== 'vk-ai-history' || !Array.isArray(event.data.items)) return;
  chrome.runtime.sendMessage({type: 'cache-history', items: event.data.items}).catch(() => {});
});
