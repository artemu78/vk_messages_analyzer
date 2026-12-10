#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character],
  );

const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'medium',
});
function formatDate(value) {
  const date = new Date(typeof value === 'number' ? value * 1000 : value);
  return value == null || Number.isNaN(date.getTime())
    ? ''
    : dateFormat.format(date);
}

function parseContext(text) {
  try {
    const messages = JSON.parse(text);
    if (
      Array.isArray(messages) &&
      messages.length > 0 &&
      messages.every(
        (message) =>
          typeof message?.author === 'string' &&
          typeof message.text === 'string',
      )
    ) {
      return messages;
    }
  } catch {
    // Context can also be plain text.
  }
  return null;
}

function renderMessage(message) {
  const speaker =
    {
      user: 'Account owner',
      companion: 'Conversation partner',
      context: 'Context',
    }[message.author] ??
    message.author ??
    'Unknown speaker';
  const context =
    message.author === 'context' ? parseContext(message.text) : null;
  const body = context
    ? `<div class="context-conversation">${context.map(renderMessage).join('')}</div>`
    : `<div class="text">${escape(message.text)}</div>`;
  return `<article><strong>${escape(speaker)}</strong> <time>${escape(formatDate(message.date))}</time>
${body}
${message.replyTo ? `<blockquote>In reply to ${renderMessage(message.replyTo)}</blockquote>` : ''}</article>`;
}

function renderRequests(requests) {
  return requests
    .map(
      (record) => `<details class="request">
<summary>${escape(formatDate(record.createdAt))} · ${escape(record.status ?? 'Unknown status')} · ${record.history?.length ?? 0} messages</summary>
${record.history?.length ? record.history.map(renderMessage).join('') : '<p>No message text was saved for this request.</p>'}
${record.intention ? `<h4>Requested reply</h4><div class="text">${escape(record.intention)}</div>` : ''}
${record.reply ? `<h4>Generated draft</h4><div class="text">${escape(record.reply)}</div>` : ''}
</details>`,
    )
    .join('');
}

function render(records) {
  const owners = new Map();
  for (const record of records) {
    const owner = record.ownerVkId
      ? `VK account ${record.ownerVkId}`
      : record.ownerId
        ? `Account ${record.ownerId}`
        : 'Unknown account';
    if (!owners.has(owner)) owners.set(owner, new Map());
    const conversations = owners.get(owner);
    const conversation = record.conversationId
      ? `Conversation ${record.conversationId}`
      : `Ungrouped request ${record.requestId ?? record.createdAt}`;
    if (!conversations.has(conversation)) conversations.set(conversation, []);
    conversations.get(conversation).push(record);
  }
  const contents = [...owners]
    .map(
      ([owner, conversations]) => `<section><h2>${escape(owner)}</h2>
${[...conversations].map(([title, requests]) => `<h3>${escape(title)}</h3>${renderRequests(requests)}`).join('')}</section>`,
    )
    .join('');
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>VK generation logs</title>
<style>
:root { color-scheme: light dark; }
body { font: 16px/1.5 system-ui, sans-serif; max-width: 860px; margin: 2rem auto; padding: 0 1rem; }
h2, h3 { overflow-wrap: anywhere; }
h3 { font-size: 1rem; }
.request, article { padding: .7rem 1rem; border: 1px solid GrayText; border-radius: .5rem; margin: .6rem 0; }
summary { cursor: pointer; }
time { font-size: .85rem; }
.text { white-space: pre-wrap; overflow-wrap: anywhere; }
.context-conversation { border-left: 2px solid GrayText; margin-top: .5rem; padding-left: 1.25rem; }
blockquote { border-inline-start: 2px solid GrayText; margin: .5rem 0; padding-inline-start: .7rem; }
</style>
<h1>VK generation logs</h1>
<p>${records.length} saved requests. Each request shows the context submitted for generation. Messages can repeat across requests.</p>
${contents || '<p>No generation records were found.</p>'}
</html>`;
}

async function download() {
  const child = spawn(
    'aws',
    [
      'dynamodb',
      'scan',
      '--table-name',
      process.env.VK_LOG_TABLE || 'vk-messages-analyzer',
      '--region',
      process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1',
      '--filter-expression',
      'recordType = :kind',
      '--expression-attribute-values',
      '{":kind":{"S":"generation"}}',
      '--projection-expression',
      '#data',
      '--expression-attribute-names',
      '{"#data":"data"}',
      '--output',
      'json',
    ],
    {
      env: { ...process.env, AWS_PAGER: '' },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
  const chunks = [];
  child.stdout.on('data', (chunk) => chunks.push(chunk));
  const [code] = await once(child, 'close');
  if (code !== 0)
    throw new Error('AWS scan failed. Check your AWS login and table access.');
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
      .Items.map((item) => JSON.parse(item.data.S))
      .sort((left, right) =>
        String(right.createdAt).localeCompare(String(left.createdAt)),
      );
  } catch {
    throw new Error('AWS returned a generation log that could not be decoded.');
  }
}

async function main() {
  const records = await download();
  const html = render(records);
  const root = fileURLToPath(new URL('../results/', import.meta.url));
  const now = new Date();
  const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  const stamp = localTime.toISOString().slice(0, -1).replace(/:/g, '-');
  await mkdir(root, { recursive: true, mode: 0o700 });
  for (let suffix = 0; ; suffix++) {
    const folder = join(root, suffix ? `${stamp}-${suffix}` : stamp);
    try {
      await mkdir(folder, { mode: 0o700 });
    } catch (error) {
      if (error.code === 'EEXIST') continue;
      throw error;
    }
    const path = join(folder, 'chats.html');
    await writeFile(path, html, { mode: 0o600, flag: 'wx' });
    console.log(`Exported ${records.length} saved requests to ${path}`);
    return;
  }
}

main().catch((error) => {
  console.error(
    error.code === 'ENOENT' && error.syscall === 'spawn aws'
      ? 'AWS CLI was not found on PATH.'
      : error.message,
  );
  process.exitCode = 1;
});
