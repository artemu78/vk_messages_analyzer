// Runs in the page world; never forwards URLs, request bodies or credentials.
(() => {
  function matches(value) {
    try {
      const url = new URL(value, location.href);
      return ['https://api.vk.ru', 'https://web.api.vk.ru'].includes(url.origin) && url.pathname === '/method/messages.getHistory';
    } catch { return false; }
  }
  function publish(payload) {
    if (Array.isArray(payload?.response?.items)) {
      window.postMessage({type: 'vk-ai-history', items: payload.response.items}, location.origin);
    }
  }
  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const result = originalFetch.apply(this, args);
    if (matches(args[0]?.url ?? args[0])) {
      result.then(response => response.clone().json()).then(publish).catch(() => {});
    }
    return result;
  };
  const open = XMLHttpRequest.prototype.open;
  const targets = new WeakSet();
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    targets.delete(this);
    if (matches(url)) targets.add(this);
    return open.call(this, method, url, ...rest);
  };
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    if (targets.has(this)) this.addEventListener('load', () => {
      try { publish(this.responseType === 'json' ? this.response : JSON.parse(this.responseText)); } catch {}
    }, {once: true});
    return send.apply(this, args);
  };
})();
