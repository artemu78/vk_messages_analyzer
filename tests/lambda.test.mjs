import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createHandler } from '../src/server/index.mjs';

test('Lambda rejects unauthorized or oversized requests before reading the secret', async () => {
  const token = 'a'.repeat(64);
  const event = {
    rawPath: '/api/generate',
    requestContext: { http: { method: 'POST' } },
    body: JSON.stringify({ intention: 'Ответь', context: 'Пример' }),
  };
  let reads = 0;
  const handler = createHandler({
    tokenHash: createHash('sha256').update(token).digest('hex'),
    getApiKey: async () => {
      reads++;
      return 'example-key';
    },
    generate: async ({ apiKey, history, intention }) => {
      assert.equal(apiKey, 'example-key');
      assert.equal(history[0].text, 'Пример');
      assert.equal(intention, 'Ответь');
      return 'Готово';
    },
  });

  assert.equal((await handler(event)).statusCode, 401);
  event.headers = { authorization: `Bearer ${token}` };
  assert.equal(
    (await handler({ ...event, body: 'x'.repeat(16001) })).statusCode,
    413,
  );
  assert.equal(reads, 0);
  assert.deepEqual(JSON.parse((await handler(event)).body), {
    reply: 'Готово',
  });
  assert.equal(reads, 1);
});

test('authenticated version route returns only the backend version without generation', async () => {
  const token = 'b'.repeat(64);
  let secretReads = 0;
  let generations = 0;
  let logs = 0;
  const handler = createHandler({
    tokenHash: createHash('sha256').update(token).digest('hex'),
    env: { BACKEND_VERSION: '0.1.18' },
    getApiKey: async () => {
      secretReads++;
      return 'unused';
    },
    generate: async () => {
      generations++;
      return 'unused';
    },
    logGeneration: async () => {
      logs++;
    },
  });
  const event = {
    rawPath: '/api/version',
    requestContext: { http: { method: 'GET' } },
    headers: { authorization: `Bearer ${token}` },
    body: 'ignored request body',
    isBase64Encoded: true,
  };

  const response = await handler(event);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(JSON.parse(response.body), { version: '0.1.18' });
  assert.equal(secretReads, 0);
  assert.equal(generations, 0);
  assert.equal(logs, 0);

  assert.equal((await handler({ ...event, headers: {} })).statusCode, 401);
  assert.equal(
    (await handler({ ...event, requestContext: { http: { method: 'POST' } } }))
      .statusCode,
    404,
  );
  assert.equal(secretReads, 0);
  assert.equal(generations, 0);
  assert.equal(logs, 0);
});
