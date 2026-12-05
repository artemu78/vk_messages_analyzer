import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createHandler} from '../src/server/index.mjs';

test('Lambda rejects unauthorized or oversized requests before reading the secret', async () => {
  const token = 'a'.repeat(64);
  const event = {
    rawPath: '/api/generate',
    requestContext: {http: {method: 'POST'}},
    body: JSON.stringify({intention: 'Ответь', context: 'Пример'})
  };
  let reads = 0;
  const handler = createHandler({
    tokenHash: createHash('sha256').update(token).digest('hex'),
    getApiKey: async () => {
      reads++;
      return 'example-key';
    },
    generate: async ({apiKey, history, intention}) => {
      assert.equal(apiKey, 'example-key');
      assert.equal(history[0].text, 'Пример');
      assert.equal(intention, 'Ответь');
      return 'Готово';
    }
  });

  assert.equal((await handler(event)).statusCode, 401);
  event.headers = {authorization: `Bearer ${token}`};
  assert.equal((await handler({...event, body: 'x'.repeat(16001)})).statusCode, 413);
  assert.equal(reads, 0);
  assert.deepEqual(JSON.parse((await handler(event)).body), {reply: 'Готово'});
  assert.equal(reads, 1);
});
