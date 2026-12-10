# Repository Guidelines

## Project Purpose

VK Messenger — AI Assistant helps people communicate on VKontakte, a Russian social network. In a one-to-one VK conversation, the user describes what they want to say and adjusts brevity, humor, and tone. The assistant uses the conversation to draft a reply. The extension inserts the draft into VK's message field for the user to review, edit, and send.

The project has two application components:

- **Chrome extension** (`src/extension/`) shows the assistant in VK, gathers conversation context and the user's intent, and inserts the generated reply into the active conversation.
- **AWS Lambda backend** (`src/server/`) is designed to process attachments and generate replies through OpenRouter. The AWS stack uses SQS for background jobs, DynamoDB for task and cache records, and private S3 storage for payloads.

See [the requirements](docs/requirements.md) for the agreed behavior. The current checkout has a local text demo and a panel on VK. The Lambda handler and live VK generation are pending.

## Design Reference

- [Stitch with Google](https://stitch.google.com/projects/18175031929359238330) — project container: **VK Messenger — AI Assistant**.

## Project Structure & Module Organization

Keep application code in `src/` and deterministic tests and sanitized fixtures in `tests/`. The AWS SAM template lives in `AWS/`; the deploy wrapper is `deploy.sh` at the repository root. The alternative Terraform configuration lives in `infra/`.

## Build, Test, and Deployment Commands

Run from the repository root:

- `node src/server/demo.mjs` starts the local text demo. Load `src/extension` in Chrome as an unpacked extension.
- `node --test` runs the automated tests.
- `bash deploy.sh` builds and deploys the AWS stack with AWS SAM. SAM manages its deployment artifact bucket. See [the SAM instructions](AWS/README.md) for the current deployment scope and Lambda configuration.

## Coding Style & Naming Conventions

Follow the conventions of the language and tooling introduced by the project. Use consistent indentation, descriptive names, and small focused modules. Name tests after the behavior or module they cover (for example, `test_message_parser.py` or `message-parser.test.js`). Add formatter or linter configuration alongside the codebase when adopting those tools, and run them before submitting changes.

Every change under `src/extension/` must include a bump to the `version` field in `src/extension/manifest.json`.

Every backend release must also bump that manifest version; redeploying an unchanged backend release keeps the same value. The backend reads its version from `BACKEND_VERSION`, which deployment snapshots from the manifest, while installed and deployed versions may differ.

Use a patch version bump for fixes and a minor version bump for new features.

## Testing Guidelines

Use the Node.js test runner for changed behavior and regression cases. Keep tests deterministic and independent of real user accounts or private data; use fixtures with sanitized sample messages. Record the command used to run the full suite in the pull request.

Before tests, run `npx prettier --write <paths>` on only the task-changed `.js`, `.mjs`, and `.cjs` files.

## Commit & Pull Request Guidelines

No Git history is available in this directory, so repository-specific commit conventions cannot be inferred. Use concise imperative commit subjects, such as `Add message export parser`. Pull requests should explain the change, note how it was verified, link related issues when applicable, and include screenshots or sample output for user-visible changes.

## Security & Configuration

Keep API tokens, cookies, and other credentials out of source control. Load secrets from environment variables or a local, ignored configuration file, and provide a sanitized example configuration if setup requires one. Treat exported messages as private data and avoid including real message content in logs, fixtures, or screenshots.
