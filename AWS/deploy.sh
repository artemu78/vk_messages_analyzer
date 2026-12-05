#!/usr/bin/env bash
set +x
set -euo pipefail

for parameter in "$@"; do
  case "$parameter" in
    OpenRouterReplyModel=*|OpenRouterAudioModel=*|OpenRouterImageModel=*|EnablePublicEndpoint=*) ;;
    *)
      printf 'Unknown deployment parameter: %s\n' "${parameter%%=*}" >&2
      exit 2
      ;;
  esac
done

script_dir=$(cd "$(dirname "$0")" && pwd)
region=${AWS_REGION:-${AWS_DEFAULT_REGION:-us-east-1}}
stack_name=${SAM_STACK_NAME:-vk-messages-analyzer-sam}
secret_name="$stack_name/openrouter"

sam build --template-file "$script_dir/template.yaml" --build-dir "$script_dir/.aws-sam/build"

if ! secret_arn=$(aws secretsmanager describe-secret --region "$region" \
  --secret-id "$secret_name" --query ARN --output text 2>&1); then
  if [[ "$secret_arn" != *ResourceNotFoundException* ]]; then
    printf '%s\n' "$secret_arn" >&2
    exit 1
  fi
  : "${OPENROUTER_API_KEY:?Export OPENROUTER_API_KEY before the first deployment}"
  secret_arn=$(printf '%s' "$OPENROUTER_API_KEY" |
    aws secretsmanager create-secret --region "$region" --name "$secret_name" \
      --secret-string file:///dev/stdin --query ARN --output text)
elif [[ -n "${OPENROUTER_API_KEY:-}" ]]; then
  printf '%s' "$OPENROUTER_API_KEY" |
    aws secretsmanager put-secret-value --region "$region" --secret-id "$secret_arn" \
      --secret-string file:///dev/stdin >/dev/null
fi

config_dir="$script_dir/.aws-sam"
token_file="$config_dir/extension-token"
if [[ ! -s "$token_file" ]]; then
  (umask 077; node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))' >"$token_file")
fi
token_hash=$(node -e 'const token = require("node:fs").readFileSync(process.argv[1], "utf8").trim(); console.log(require("node:crypto").createHash("sha256").update(token).digest("hex"))' "$token_file")
deploy_parameters=(EnableLambda=true EnablePublicEndpoint=true "OpenRouterSecretArn=$secret_arn" "ExtensionTokenHash=$token_hash")

sam deploy --template-file "$script_dir/.aws-sam/build/template.yaml" \
  --stack-name "$stack_name" --region "$region" --capabilities CAPABILITY_IAM \
  --resolve-s3 --no-confirm-changeset --no-fail-on-empty-changeset --parameter-overrides \
  "${deploy_parameters[@]}" "$@"


api_url=$(aws cloudformation describe-stacks --region "$region" --stack-name "$stack_name" \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue | [0]" --output text)

node "$script_dir/configure-extension.mjs" "$api_url" "$token_file"
