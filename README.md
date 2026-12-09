# VK Messenger — AI Assistant

Первый этап — локальный текстовый стенд Chrome-расширения на обезличенной переписке. Требования к рабочей версии описаны в [docs/requirements.md](docs/requirements.md).

## Запуск стенда

1. Запустите `node src/server/demo.mjs` из корня проекта. Требуется Node.js 22.
2. Откройте `chrome://extensions`, включите режим разработчика и загрузите папку `src/extension` как распакованное расширение.
3. Откройте `http://127.0.0.1:8787/im/convo/2`. Введите намерение, например «Договорись о времени встречи», и нажмите «Подготовить черновик». После подтверждения черновик появится в поле «Сообщение».

По умолчанию сервер возвращает фиксированный демо-ответ. Чтобы проверить реальную генерацию на той же обезличенной переписке, запустите сервер с переменными окружения `OPENROUTER_API_KEY` и `OPENROUTER_REPLY_MODEL`. Ключ используется только локальным сервером.

## Текстовые черновики в VK

Для генерации в диалоге VK разверните Lambda по [инструкции AWS SAM](AWS/README.md)
и перезагрузите расширение в Chrome. Контекст можно вставить вручную.
Готовый черновик появляется в панели расширения, откуда его можно скопировать в поле сообщения.

## Проверки

```sh
node --test
```

## AWS infrastructure

See [infra/README.md](infra/README.md) for Terraform or [AWS/README.md](AWS/README.md) for AWS SAM. Both use the same Lambda deployment package contract.

## Privacy policy

**VK Messenger — AI Assistant** · Last updated: December 6, 2026

This policy describes the current text-drafting extension. Its single purpose is to help users prepare replies in VK Messenger using conversation context, their instructions, and tone, brevity and humor settings. The user reviews the draft and decides whether to send it. The extension does not automatically send messages.

### Data accessed and stored locally

On vk.ru, the extension reads message-history responses loaded by VK and caches their message records in Chrome's local extension storage. These records can contain message text, timestamps, participant and conversation identifiers, and additional message metadata supplied by VK, including attachment metadata. This cache is not limited to the conversation currently used for generation. The extension also stores style preferences and consent choices locally. It does not collect VK passwords, cookies or session tokens, or track browsing history across other websites.

The local history cache currently has no automatic expiry. To remove it and reset saved preferences and consent, remove the extension through Chrome's extension management page. Closing a VK tab does not clear the cache.

### Data sent for reply generation

When you request a draft, the extension sends your instruction, style settings, the active conversation identifier and selected text context from that conversation to the configured backend hosted on Amazon Web Services (AWS). Selected context includes message text, timestamps and author roles. Before the first live generation, the extension asks for consent to this transmission; that choice is remembered locally.

The backend sends your instruction, style settings and text context to OpenRouter and the AI model provider selected through OpenRouter to generate a reply. The active conversation identifier is not included in the backend's model request. The current generation request does not upload attachment files. Text you enter or messages included in the context may themselves contain personal or sensitive information; include only information you are willing to share with these processing services.

Live generation requests use HTTPS. The optional local development demo communicates with a server on your own computer and can also use OpenRouter when configured to do so.

### Purpose, sharing and third-party processing

Data is used to provide relevant reply drafts and remember your preferences. We do not sell user data, use it for advertising, transfer it for purposes unrelated to this extension's single purpose, or use it to determine creditworthiness or for lending. Transfers to AWS, OpenRouter and the selected AI provider support the requested reply-generation service.

These services process data under their own applicable terms and privacy practices. See the [AWS Privacy Notice](https://aws.amazon.com/privacy/) and [OpenRouter Privacy Policy](https://openrouter.ai/privacy). The selected model provider can vary with backend configuration, including automatic model routing. Provider retention and any training use depend on the provider and account configuration; this extension does not guarantee zero retention or exclusion from model training.

### Retention and deletion

The current backend does not intentionally save message bodies or generated replies in an application database or object store. Its error logging records technical error details rather than conversation text. Infrastructure and processing providers may retain operational records or request data under their own settings and policies. Removing the extension deletes its local storage but does not delete records already retained by those providers.

### Your choices and contact

You can stop using generation at any time, remove the extension to clear its local data, and avoid submitting sensitive content. For privacy questions or deletion requests concerning developer-controlled data, contact the developer through the [GitHub profile linked to this project](https://github.com/artemu78). Do not post private messages, credentials or other sensitive information in public GitHub issues.

This policy will be updated when the extension's data practices change.
