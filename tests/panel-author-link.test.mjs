import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const panelJs = await readFile(
  new URL('../src/extension/panel.js', import.meta.url),
  'utf8',
);
const panelCss = await readFile(
  new URL('../src/extension/panel.css', import.meta.url),
  'utf8',
);

test('panel has the approved description and an independent external author link', () => {
  assert.match(
    panelJs,
    /Опишите ответ, настройте стиль и перенесите текст в поле «Сообщение»\./,
  );
  assert.match(
    panelJs,
    /<a class="vk-ai-author-link" href="https:\/\/reva-studio\.online\/" target="_blank" rel="noopener noreferrer">Сайт автора ↗<\/a>/,
  );
  assert.match(
    panelJs,
    /<header class="vk-ai-header"><button class="vk-ai-toggle"/,
  );
  assert.doesNotMatch(panelJs, /<header[^>]*role="button"/);
  assert.match(panelJs, /event\.target\.closest\((['"])a, button\1\)/);
  assert.match(
    panelJs,
    /toggle\.addEventListener\((['"])click\1,\s*collapsePanel\)/,
  );
});

test('author link stays underlined and does not change size or collapse layout', () => {
  assert.match(
    panelCss,
    /\.vk-ai-author-link\s*\{[^}]*font:\s*inherit;[^}]*text-decoration:\s*underline;/s,
  );
  assert.match(
    panelCss,
    /\.vk-ai-author-link\s*\{[^}]*white-space:\s*nowrap;/s,
  );
  assert.match(
    panelCss,
    /\.vk-ai-panel--collapsed \.vk-ai-header p \{ display: none; \}/,
  );
});
