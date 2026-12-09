import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createGenerationLogger} from '../src/server/generation-log.mjs';
import {createHandler} from '../src/server/index.mjs';

const generation = {peer: '123', requestedModel: 'openrouter/auto', actualModel: 'provider/model',
  intention: 'private intention', history: [{text: 'private context'}], reply: 'private reply',
  style: {tone: 50}, usage: {total_tokens: 10}, durationMs: 42, status: 'success'};

for (const mode of ['off', 'invalid', 'metadata', 'full']) {
  test(`generation logging mode ${mode} respects content boundaries`, async () => {
    const writes = [];
    await createGenerationLogger({env: {GENERATION_LOG_MODE: mode, TABLE_NAME: 'fixture',
      EXTENSION_TOKEN_HASH: 'fixture-key'}, put: async item => writes.push(item),
      now: () => 1700000000000, id: () => 'fixture-id'})(generation);
    if (['off', 'invalid'].includes(mode)) return assert.equal(writes.length, 0);
    const item = writes[0].Item;
    const record = JSON.parse(item.data.S);
    assert.equal(record.actualModel, 'provider/model');
    assert.equal(record.requestedModel, 'openrouter/auto');
    assert.equal(record.conversationId.length, 64);
    assert.notEqual(record.conversationId, generation.peer);
    assert.equal(item.expires_at.N, String(1700000000 + 90 * 86400));
    assert.equal('history' in record, mode === 'full');
    assert.equal('reply' in record, mode === 'full');
    assert.equal('intention' in record, mode === 'full');
    assert.equal('peer' in record, false);
    if (mode === 'metadata') assert.equal(item.data.S.includes('private'), false);
  });
}

test('handler logs success and failures without allowing logging failure to change reply', async () => {
  const token = 'a'.repeat(64);
  const event = {rawPath: '/api/generate', requestContext: {http: {method: 'POST'}},
    headers: {authorization: `Bearer ${token}`}, body: JSON.stringify({intention: 'Reply', peer: '123'})};
  for (const fails of [false, true]) {
    const records = [];
    const handler = createHandler({getApiKey: async () => 'fixture', model: 'openrouter/auto',
      tokenHash: createHash('sha256').update(token).digest('hex'),
      generate: async () => {
        if (fails) throw Object.assign(new Error('private upstream text'), {upstreamStatus: 429});
        return {reply: 'Hello', actualModel: 'provider/model'};
      }, logGeneration: async record => {records.push(record); throw new Error('write failed');}});
    const response = await handler(event);
    assert.equal(response.statusCode, fails ? 502 : 200);
    assert.equal(records.length, 1);
    assert.equal(records[0].status, fails ? 'error' : 'success');
    if (!fails) assert.deepEqual(JSON.parse(response.body), {reply: 'Hello'});
  }
});

test('owner grouping spans peers while conversation grouping separates owners', async () => {
  async function record(ownerVkId, peer, mode = 'full') {
    let saved;
    await createGenerationLogger({env: {GENERATION_LOG_MODE: mode, EXTENSION_TOKEN_HASH: 'fixture'},
      put: async item => { saved = JSON.parse(item.Item.data.S); }})({...generation, ownerVkId, peer});
    return saved;
  }
  const a = await record('7', '123');
  const b = await record('7', '456');
  const c = await record('8', '123');
  assert.equal(a.ownerId, b.ownerId);
  assert.notEqual(a.ownerId, c.ownerId);
  assert.notEqual(a.conversationId, c.conversationId);
  assert.equal(a.ownerVkId, '7');
  assert.equal((await record('7', '123', 'metadata')).ownerVkId, undefined);
  assert.equal((await record('invalid', '123')).ownerId, undefined);
  assert.equal((await record(undefined, '123')).ownerIdentitySource, 'unavailable');
});
