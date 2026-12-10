# AWS SAM deployment

From the repository root, using your existing AWS CLI session and an exported
`OPENROUTER_API_KEY`, run:

```sh
bash deploy.sh
```

The wrapper uses `AWS_REGION` or `AWS_DEFAULT_REGION`, falling back to
`us-east-1`. Set `SAM_STACK_NAME` to override `vk-messages-analyzer-sam`.
Use either SAM or [Terraform](../infra/README.md) for a given environment.

The script stores the key in Secrets Manager at `<stack-name>/openrouter`.
Subsequent deploys use the stored value when the environment variable is unset
and update it when the variable is set. Lambda reads the current value at
runtime. For text replies the default is `openrouter/auto`. Override it with
`bash deploy.sh OpenRouterReplyModel=PROVIDER/MODEL`.

The Function URL requires a separate private bearer token. Deployment generates
the token under `AWS/.aws-sam/` and writes the endpoint and token to the ignored
`src/extension/aws-config.local.json`. Keep that file private and exclude it from
any distribution. Set `EnablePublicEndpoint=false` to disable the URL.

## Release versions

`deploy.sh` reads the top-level `version` from `src/extension/manifest.json`,
validates it, and snapshots it into Lambda's `BACKEND_VERSION` setting. Bump
that manifest version for each extension or backend release, including
backend-only changes. Redeploying an unchanged release keeps the same version.
The authenticated `GET /api/version` route returns only that value. The version
installed in a user's browser and the version deployed to Lambda can differ
until the extension is updated or reloaded; the extension's About disclosure
shows both values. The root `package.json` does not carry a second version.

Load or reload the unpacked `src/extension` directory at
`chrome://extensions`, then refresh a conversation at
`https://vk.ru/im/convo/<id>`. Enter an intention, add any relevant context
manually, and generate a draft. Copy the draft into VK's message field and
review it before sending. This deployment supports personal text drafting.
Automatic VK history retrieval, insertion into the native composer, attachment
processing, per-account quotas, and background jobs are pending.

## Generation logging

Lambda records one generation event per validated, authorized request in the
existing DynamoDB table. Deploy with one of:

```sh
bash deploy.sh GenerationLogMode=metadata
bash deploy.sh GenerationLogMode=full
bash deploy.sh GenerationLogMode=off
```

The template default is `metadata`, while the deployment wrapper defaults to `off`: requested model, actual model reported by OpenRouter
(null when absent), generation ID, token counts/cost when available, duration,
status, and upstream HTTP error status. `full` additionally stores the intention,
style, supplied conversation context, and reply. It saves only the context sent
for that request, not the complete VK conversation. Rejected requests are not logged.

To stop new logging without deployment, open the Lambda function in AWS Console,
Configuration → Environment variables, and set `GENERATION_LOG_MODE` to `off`.
Use `metadata` or `full` to resume. Unknown mode values also disable logging.
An in-flight request may still finish writing. This setting does not delete old
records; a subsequent SAM deployment can reset it to the template/configured value.

To download a readable HTML snapshot, run from the repository root:

```bash
./scripts/export-chats.mjs
```

The script uses your existing AWS CLI credentials and prints the path to
`results/<local-date-and-time>/chats.html`. Each run creates a private folder
under the gitignored `results/` directory. Open the file in a browser and
expand a request to read its captured messages and generated draft. Set
`VK_LOG_TABLE` for a custom table name. The region comes from `AWS_REGION`
or `AWS_DEFAULT_REGION`, with `us-east-1` as the fallback.

In DynamoDB Explore items, scan the table for `recordType = generation`. Each item
has a timestamped `pk` and a JSON `data` attribute containing the event. Export and
parse `data` for analysis; there is no conversation-query index yet. `conversationId`
is a keyed hash of the supplied peer identifier, using the extension token hash;
rotating that token changes the grouping. Raw peer IDs and credentials are omitted.

Records use the table's existing `expires_at` TTL with `DATA_RETENTION_DAYS` (90 by
default). TTL cleanup is asynchronous. Switching logging off leaves existing records
subject to that expiry. Oversized records are skipped; write errors emit a generic
CloudWatch message without conversation content and do not fail generation. Database
writes have a two-second timeout and no retries. The local demo does not persist logs.

Interactive deployment prompts for logging (`off`, `metadata`, or `full`, default
`off`) and `OpenRouterReplyModel` (default `openrouter/auto`) before building.
Press Enter to accept each default. Explicit command-line parameters skip their
respective prompts. Without an interactive terminal, the wrapper uses these defaults
for omitted parameters. Answers are not saved between runs.

Extension 0.1.15 adds owner grouping for new requests. The extension derives
`ownerVkId` only from a single consistent positive `from_id` on outgoing
(`out = 1`) messages in the active conversation. Without that evidence the owner
is unavailable. This is client-reported identity, not authenticated VK identity.
Logs include a keyed `ownerId` for grouping across conversations; full mode also
includes `ownerVkId`. Conversation hashes now include the owner when available,
so the same peer used by different owners has separate conversation groups.
Old extensions and historical logs remain unassigned. Install/publish the new
extension to populate these fields. Token rotation changes the keyed hashes.
