import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const workerSource = await readFile(
  new URL('../src/extension/worker.js', import.meta.url),
  'utf8',
);

function loadWorker(fetch) {
  const listeners = [];
  const chrome = {
    runtime: {
      onMessage: { addListener: (listener) => listeners.push(listener) },
      getURL: (path) => `chrome-extension://fixture/${path}`,
    },
  };
  runInNewContext(workerSource, {
    AbortSignal,
    URL,
    chrome,
    fetch,
    importScripts() {},
  });
  return listeners.at(-1);
}

test('version message uses the authenticated configured API origin and sends no body', async () => {
  const calls = [];
  const listener = loadWorker(async (url, options) => {
    calls.push({ url: String(url), options });
    if (calls.length === 1) {
      return {
        ok: true,
        json: async () => ({
          origin: 'https://fixture.lambda-url.us-east-1.on.aws',
          token: 'c'.repeat(64),
        }),
      };
    }
    return { ok: true, json: async () => ({ version: '0.1.18' }) };
  });
  let keepChannelOpen;
  const responsePromise = new Promise((resolve) => {
    keepChannelOpen = listener(
      { type: 'get-version', request: { private: 'must not be sent' } },
      { url: 'https://vk.ru/im/convo/123' },
      resolve,
    );
  });
  assert.equal(keepChannelOpen, true);
  const result = await responsePromise;

  assert.equal(result.serverVersion, '0.1.18');
  assert.equal(calls.length, 2);
  assert.equal(
    calls[0].url,
    'chrome-extension://fixture/aws-config.local.json',
  );
  assert.equal(
    calls[1].url,
    'https://fixture.lambda-url.us-east-1.on.aws/api/version',
  );
  assert.equal(calls[1].options.method, 'GET');
  assert.equal(calls[1].options.body, undefined);
  assert.equal(
    calls[1].options.headers.Authorization,
    `Bearer ${'c'.repeat(64)}`,
  );
  assert.equal(calls[1].options.cache, 'no-store');
});

test('version message rejects senders outside the conversation routes', () => {
  let fetches = 0;
  const listener = loadWorker(async () => {
    fetches++;
  });
  const respond = () => assert.fail('Unexpected response');
  assert.equal(
    listener(
      { type: 'get-version' },
      { url: 'https://example.com/im/convo/123' },
      respond,
    ),
    undefined,
  );
  assert.equal(
    listener(
      { type: 'get-version' },
      { url: 'https://vk.ru/settings' },
      respond,
    ),
    undefined,
  );
  assert.equal(fetches, 0);
});

test('local demo version request stays local and does not add authorization', async () => {
  let call;
  const listener = loadWorker(async (url, options) => {
    call = { url: String(url), options };
    return { ok: true, json: async () => ({ version: 'local' }) };
  });
  const responsePromise = new Promise((resolve) => {
    listener(
      { type: 'get-version' },
      { url: 'http://127.0.0.1:8787/im/convo/2' },
      resolve,
    );
  });
  const result = await responsePromise;

  assert.equal(result.serverVersion, 'local');
  assert.equal(call.url, 'http://127.0.0.1:8787/api/version');
  assert.equal(call.options.method, 'GET');
  assert.equal(call.options.headers.Authorization, undefined);
  assert.equal(call.options.body, undefined);
});
