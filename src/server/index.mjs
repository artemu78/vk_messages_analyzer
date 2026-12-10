import { createHash, timingSafeEqual } from 'node:crypto';
import { createGenerationLogger } from './generation-log.mjs';
import { generateReply } from './history.mjs';

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
    body: JSON.stringify(body),
  };
}

function authorized(event, expected) {
  const token = event.headers?.authorization?.match(
    /^Bearer ([a-f0-9]{64})$/,
  )?.[1];
  return Boolean(
    token &&
    expected.length === 32 &&
    timingSafeEqual(expected, createHash('sha256').update(token).digest()),
  );
}

export function createHandler({
  getApiKey,
  tokenHash,
  model,
  env = process.env,
  backendVersion = env.BACKEND_VERSION,
  generate = generateReply,
  logGeneration = async () => {},
}) {
  const expected = Buffer.from(tokenHash ?? '', 'hex');
  return async (event) => {
    const method = event.requestContext?.http?.method;
    const route =
      event.rawPath === '/api/version' && method === 'GET'
        ? 'version'
        : event.rawPath === '/api/generate' && method === 'POST'
          ? 'generate'
          : null;
    if (!route) return json(404, { error: 'Маршрут не найден' });
    if (!authorized(event, expected))
      return json(401, { error: 'Требуется ключ доступа расширения' });

    if (route === 'version') {
      if (typeof backendVersion !== 'string' || !backendVersion) {
        return json(503, { error: 'Версия сервера не настроена' });
      }
      return json(200, { version: backendVersion });
    }

    if (typeof event.body !== 'string' || event.isBase64Encoded) {
      return json(400, { error: 'Ожидается JSON' });
    }
    if (Buffer.byteLength(event.body) > 16000)
      return json(413, { error: 'Запрос слишком длинный' });

    let request;
    try {
      request = JSON.parse(event.body);
    } catch {
      return json(400, { error: 'Некорректный JSON' });
    }
    const { intention, style = {}, context = '' } = request ?? {};
    if (
      typeof intention !== 'string' ||
      !intention.trim() ||
      intention.length > 2000 ||
      typeof context !== 'string' ||
      context.length > 4000 ||
      !style ||
      typeof style !== 'object' ||
      Array.isArray(style)
    ) {
      return json(400, { error: 'Проверьте намерение и контекст' });
    }
    const settings = { tone: 50, brevity: 50, humor: 0 };
    for (const key of Object.keys(settings)) {
      if (Number.isFinite(style[key]))
        settings[key] = Math.max(0, Math.min(100, style[key]));
    }

    const history = context.trim()
      ? [{ author: 'context', text: context.trim() }]
      : [];
    const started = Date.now();
    const log = async (result) => {
      try {
        await logGeneration({
          ownerVkId: request.ownerVkId,
          peer: request.peer,
          history,
          intention: intention.trim(),
          style: settings,
          requestedModel: model,
          durationMs: Date.now() - started,
          ...result,
        });
      } catch {
        console.error('Generation log write failed');
      }
    };
    try {
      const result = await generate({
        history,
        intention: intention.trim(),
        style: settings,
        apiKey: await getApiKey(),
        model,
      });
      const generation =
        typeof result === 'string' ? { reply: result } : result;
      await log({ ...generation, status: 'success' });
      return json(200, { reply: generation.reply });
    } catch (error) {
      await log({ status: 'error', upstreamStatus: error.upstreamStatus });
      console.error('Reply generation failed', {
        name: error.name,
        code: error.code,
        upstreamStatus: error.upstreamStatus,
        awsStatus: error.$metadata?.httpStatusCode,
      });
      return json(502, { error: 'Не удалось подготовить ответ' });
    }
  };
}

let secrets;
export const handler = createHandler({
  tokenHash: process.env.EXTENSION_TOKEN_HASH,
  logGeneration: createGenerationLogger(),
  model: process.env.OPENROUTER_REPLY_MODEL || 'openrouter/auto',
  async getApiKey() {
    const { SecretsManagerClient, GetSecretValueCommand } =
      await import('@aws-sdk/client-secrets-manager');
    secrets ??= new SecretsManagerClient({});
    const { SecretString } = await secrets.send(
      new GetSecretValueCommand({
        SecretId: process.env.OPENROUTER_SECRET_ARN,
      }),
    );
    if (!SecretString) throw new Error('Empty OpenRouter secret');
    return SecretString;
  },
});
