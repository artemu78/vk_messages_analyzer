import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {generateReply, normalizeHistory} from '../src/server/history.mjs';

const fixture = JSON.parse(await readFile(new URL('./fixtures/history.json', import.meta.url)));

test('history retains ordering, author and reply outside the top-level list', () => {
  const history = normalizeHistory(fixture.response, '1');
  assert.deepEqual(history.map(message => message.id), [12, 13]);
  assert.equal(history[0].author, 'user');
  assert.equal(history[1].author, 'companion');
  assert.equal(history[1].replyTo.id, 11);
  assert.equal(history[1].replyTo.author, 'user');
});

test('generation sends intention, style and structured history to OpenRouter', async () => {
  const history = normalizeHistory(fixture.response, 1);
  const intention = 'Договорись о времени';
  const style = {tone: 60, brevity: 70, humor: 0};
  const reply = await generateReply({
    history, intention, style, apiKey: 'fixture-key', model: 'fixture-model',
    fetcher: async (url, options) => {
      assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
      assert.equal(options.headers.Authorization, 'Bearer fixture-key');
      const payload = JSON.parse(options.body);
      assert.equal(payload.model, 'fixture-model');
      assert.deepEqual(JSON.parse(payload.messages[1].content), {history, intention, style});
      return Response.json({model: 'provider/actual', id: 'gen-fixture', usage: {total_tokens: 12}, choices: [{message: {content: ' Во сколько? '}}]});
    }
  });
  assert.equal(reply.reply, 'Во сколько?');
  assert.equal(reply.actualModel, 'provider/actual');
  assert.deepEqual(reply.usage, {total_tokens: 12});
});
