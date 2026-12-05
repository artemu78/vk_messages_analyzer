# AWS SAM deployment

From the repository root, using your existing AWS CLI session and an exported
`OPENROUTER_API_KEY`, run:

```sh
bash AWS/deploy.sh
```

The wrapper uses `AWS_REGION` or `AWS_DEFAULT_REGION`, falling back to
`us-east-1`. Set `SAM_STACK_NAME` to override `vk-messages-analyzer-sam`.
Use either SAM or [Terraform](../infra/README.md) for a given environment.

The script stores the key in Secrets Manager at `<stack-name>/openrouter`.
Subsequent deploys use the stored value when the environment variable is unset
and update it when the variable is set. Lambda reads the current value at
runtime. For text replies the default is `openrouter/auto`. Override it with
`bash AWS/deploy.sh OpenRouterReplyModel=PROVIDER/MODEL`.

The Function URL requires a separate private bearer token. Deployment generates
the token under `AWS/.aws-sam/` and writes the endpoint and token to the ignored
`src/extension/aws-config.local.json`. Keep that file private and exclude it from
any distribution. Set `EnablePublicEndpoint=false` to disable the URL.

Load or reload the unpacked `src/extension` directory at
`chrome://extensions`, then refresh a conversation at
`https://vk.ru/im/convo/<id>`. Enter an intention, add any relevant context
manually, and generate a draft. Copy the draft into VK's message field and
review it before sending. This deployment supports personal text drafting.
Automatic VK history retrieval, insertion into the native composer, attachment
processing, per-account quotas, and background jobs are pending.
