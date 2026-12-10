import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { generateReply, normalizeHistory } from './history.mjs';

const html = await readFile(
  new URL('../../tests/fixtures/dialog.html', import.meta.url),
);
const { response } = JSON.parse(
  await readFile(new URL('../../tests/fixtures/history.json', import.meta.url)),
);
const history = normalizeHistory(response, 1);
const apiKey = process.env.OPENROUTER_API_KEY;
const model = process.env.OPENROUTER_REPLY_MODEL;

if (model && !apiKey) {
  throw new Error(
    'Задайте OPENROUTER_API_KEY и OPENROUTER_REPLY_MODEL вместе.',
  );
}

function json(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(value));
}

createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/api/version') {
    return json(response, 200, {
      version: process.env.BACKEND_VERSION || 'local',
    });
  }
  if (request.method === 'GET' && /^\/im\/convo\/\d+$/.test(request.url)) {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return response.end(html);
  }
  if (request.method !== 'POST' || request.url !== '/api/generate') {
    return json(response, 404, { error: 'Маршрут не найден' });
  }

  try {
    let body = '';
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 16000)
        return json(response, 413, { error: 'Запрос слишком длинный' });
    }
    const { intention, style } = JSON.parse(body);
    if (typeof intention !== 'string' || !intention.trim()) {
      return json(response, 400, { error: 'Укажите намерение' });
    }
    const reply = model
      ? (await generateReply({ history, intention, style, apiKey, model }))
          .reply
      : 'Отлично, давай в субботу после обеда! Во сколько тебе удобно?';
    return json(response, 200, { reply });
  } catch {
    return json(response, 502, { error: 'Не удалось подготовить ответ' });
  }
}).listen(8787, '127.0.0.1', () => {
  console.log(
    `http://127.0.0.1:8787/im/convo/2 (${model ? 'OpenRouter' : 'демо-ответ'})`,
  );
});
