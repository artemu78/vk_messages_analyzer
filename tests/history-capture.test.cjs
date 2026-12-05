const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
test('captures both VK API hosts and ignores unrelated requests', async () => {
  const published = [];
  const response = {clone: () => ({json: async () => ({response: {items: []}})})};
  const window = {fetch: async () => response, postMessage: value => published.push(value)};
  function XMLHttpRequest() {}
  XMLHttpRequest.prototype = {open() {}, send() {}};
  vm.runInNewContext(fs.readFileSync('src/extension/history-capture.js', 'utf8'), {
    window, XMLHttpRequest, URL, location: {href: 'https://vk.ru/', origin: 'https://vk.ru'}
  });
  for (const host of ['api.vk.ru', 'web.api.vk.ru', 'unrelated.example']) {
    await window.fetch(`https://${host}/method/messages.getHistory?v=5.291`);
  }
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(published.length, 2);
});
