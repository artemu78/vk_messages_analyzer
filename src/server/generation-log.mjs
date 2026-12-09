import {createHmac, randomUUID} from 'node:crypto';

let client;
async function putItem(input) {
  const {DynamoDBClient, PutItemCommand} = await import('@aws-sdk/client-dynamodb');
  client ??= new DynamoDBClient({maxAttempts: 1});
  await client.send(new PutItemCommand(input), {abortSignal: AbortSignal.timeout(2000)});
}

// Unknown modes fail closed. Only explicitly selected content fields can be persisted.
export function createGenerationLogger({env = process.env, put = putItem,
  now = () => Date.now(), id = randomUUID} = {}) {
  return async generation => {
    const mode = env.GENERATION_LOG_MODE ?? 'metadata';
    if (!['metadata', 'full'].includes(mode)) return;
    const timestamp = now();
    const requestId = id();
    const configuredDays = Number(env.DATA_RETENTION_DAYS ?? 90);
    const days = Number.isFinite(configuredDays) && configuredDays > 0 ? configuredDays : 90;
    const record = {
      requestId, createdAt: new Date(timestamp).toISOString(),
      requestedModel: generation.requestedModel ?? null,
      actualModel: generation.actualModel ?? null,
      generationId: generation.generationId ?? null,
      usage: generation.usage ?? {}, durationMs: generation.durationMs,
      status: generation.status,
      ...(Number.isInteger(generation.upstreamStatus) ? {upstreamStatus: generation.upstreamStatus} : {})
    };
    const ownerVkId = typeof generation.ownerVkId === 'string' &&
      /^[1-9][0-9]{0,15}$/.test(generation.ownerVkId) ? generation.ownerVkId : null;
    record.ownerIdentitySource = ownerVkId ? 'client-outgoing-message' : 'unavailable';
    if (ownerVkId && env.EXTENSION_TOKEN_HASH) {
      record.ownerId = createHmac('sha256', env.EXTENSION_TOKEN_HASH)
        .update(`owner:${ownerVkId}`).digest('hex');
      if (mode === 'full') record.ownerVkId = ownerVkId;
    }
    if (typeof generation.peer === 'string' && generation.peer.length <= 100 && env.EXTENSION_TOKEN_HASH) {
      record.conversationId = createHmac('sha256', env.EXTENSION_TOKEN_HASH).update(ownerVkId ? `owner:${ownerVkId}:peer:${generation.peer}` : generation.peer).digest('hex');
    }
    if (mode === 'full') {
      Object.assign(record, {intention: generation.intention, style: generation.style,
        history: generation.history, reply: generation.reply ?? null});
    }
    const data = JSON.stringify(record);
    // Leave room under DynamoDB's item size limit even for unusually large model replies.
    if (Buffer.byteLength(data) > 350000) throw new Error('Generation log too large');
    await put({TableName: env.TABLE_NAME, Item: {
      pk: {S: `generation#${record.createdAt}#${requestId}`},
      recordType: {S: 'generation'},
      expires_at: {N: String(Math.floor(timestamp / 1000 + days * 86400))},
      data: {S: data}
    }});
  };
}
