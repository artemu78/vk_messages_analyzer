import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {createHandler} from '../src/server/index.mjs';
import {generateReply} from '../src/server/history.mjs';
const {buildGenerationRequest} = createRequire(import.meta.url)('../src/extension/generation-request.js');

test('active conversation reaches the OpenRouter payload through Lambda', async () => {
  const request = buildGenerationRequest({2: {
    2: {peer_id: 2, from_id: 1, date: 20, conversation_message_id: 2, text: 'Saturday works'},
    1: {peer_id: 2, from_id: 2, date: 10, conversation_message_id: 1, text: 'When can we meet?'}
  }, 3: {1: {peer_id: 3, text: 'Unrelated private conversation'}}}, '2', 'Agree on a time', {});
  const token = 'a'.repeat(64);
  const handler = createHandler({tokenHash: createHash('sha256').update(token).digest('hex'),
    getApiKey: async () => 'synthetic', model: 'synthetic',
    generate: args => generateReply({...args, fetcher: async (_, options) => {
      const payload = JSON.parse(JSON.parse(options.body).messages[1].content);
      assert.deepEqual(JSON.parse(payload.history[0].text).map(m => [m.author, m.text]),
        [['companion', 'When can we meet?'], ['user', 'Saturday works']]);
      assert.equal(payload.intention, request.intention);
      return Response.json({choices: [{message: {content: 'At noon?'}}]});
    }})});
  const response = await handler({rawPath: '/api/generate', requestContext: {http: {method: 'POST'}},
    headers: {authorization: `Bearer ${token}`}, body: JSON.stringify(request)});
  assert.equal(response.statusCode, 200);
});

test('context stays within Lambda limits and keeps newest messages', () => {
  const cache = {2: Object.fromEntries(Array.from({length: 100}, (_, i) => [i,
    {peer_id: 2, from_id: 2, date: i, conversation_message_id: i, text: 'sample '.repeat(30)}]))};
  const request = buildGenerationRequest(cache, '2', 'Reply', {});
  assert.ok(request.context.length <= 4000);
  assert.ok(Buffer.byteLength(JSON.stringify(request)) <= 16000);
  assert.equal(JSON.parse(request.context).at(-1).date, 99);
  assert.equal(buildGenerationRequest({}, '2', 'Reply', {}).context, '');
});

test('owner comes only from unambiguous outgoing messages in the active conversation', () => {
  const outgoing = {peer_id: 2, from_id: 7, out: 1, text: 'Sample'};
  const build = items => buildGenerationRequest({2: items}, '2', 'Reply', {});
  assert.equal(build({1: outgoing}).ownerVkId, '7');
  assert.equal(build({1: {...outgoing, out: 0}}).ownerVkId, undefined);
  assert.equal(build({1: {...outgoing, peer_id: 3}}).ownerVkId, undefined);
  assert.equal(build({1: outgoing, 2: {...outgoing, from_id: 8}}).ownerVkId, undefined);
});
