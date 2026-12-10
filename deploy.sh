#!/usr/bin/env bash
set +x
set -euo pipefail

log_mode=
reply_model=
for parameter in "$@"; do
  case "$parameter" in
    GenerationLogMode=*) log_mode=${parameter#*=} ;;
    OpenRouterReplyModel=*) reply_model=${parameter#*=} ;;
    OpenRouterAudioModel=*|OpenRouterImageModel=*|EnablePublicEndpoint=*) ;;
    *)
      printf 'Unknown deployment parameter: %s\n' "${parameter%%=*}" >&2
      exit 2
      ;;
  esac
done

if [[ -z "$log_mode" ]]; then
  if [[ -t 0 ]]; then
    printf 'Generation logging:\n  1) off — no logging (default)\n  2) metadata — model, usage and timing only\n  3) full — include conversation text and replies\n'
    while true; do
      read -r -p 'Choose logging [1/off]: ' log_mode || log_mode=off
      case "$log_mode" in
        ''|1|off) log_mode=off; break ;;
        2|metadata) log_mode=metadata; break ;;
        3|full) log_mode=full; break ;;
        *) printf 'Choose 1, 2, 3, off, metadata, or full.\n' ;;
      esac
    done
  else
    log_mode=off
  fi
fi
case "$log_mode" in
  off|metadata|full) ;;
  *) printf 'Invalid GenerationLogMode: %s\n' "$log_mode" >&2; exit 2 ;;
esac

if [[ -z "$reply_model" ]]; then
  if [[ -t 0 ]]; then
    read -r -p 'OpenRouterReplyModel [openai/gpt-6.2-sol]: ' reply_model || reply_model=
  fi
  reply_model=${reply_model:-openai/gpt-6.2-sol}
fi
# Prepend defaults; explicit arguments remain last and take precedence.
set -- "GenerationLogMode=$log_mode" "OpenRouterReplyModel=$reply_model" "$@"

script_dir=$(cd "$(dirname "$0")" && pwd)
aws_dir="$script_dir/AWS"
manifest_file="$script_dir/src/extension/manifest.json"
if ! backend_version=$(node -e '
  const fs = require("node:fs");
  const manifest = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const version = manifest.version;
  const parts = typeof version === "string" ? version.split(".") : [];
  const valid = /^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){0,3}$/.test(version ?? "") &&
    parts.length > 0 && parts.every(part => Number(part) <= 65535) &&
    !parts.every(part => Number(part) === 0);
  if (!valid) {
    process.stderr.write("Invalid Chrome extension version in src/extension/manifest.json.\n");
    process.exit(1);
  }
  process.stdout.write(version);
' "$manifest_file"); then
  printf 'Cannot deploy without a valid backend version from src/extension/manifest.json.\n' >&2
  exit 2
fi
region=${AWS_REGION:-${AWS_DEFAULT_REGION:-us-east-1}}
stack_name=${SAM_STACK_NAME:-vk-messages-analyzer-sam}
secret_name="$stack_name/openrouter"

sam build --template-file "$aws_dir/template.yaml" --build-dir "$aws_dir/.aws-sam/build"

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

config_dir="$aws_dir/.aws-sam"
token_file="$config_dir/extension-token"
if [[ ! -s "$token_file" ]]; then
  (umask 077; node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))' >"$token_file")
fi
token_hash=$(node -e 'const token = require("node:fs").readFileSync(process.argv[1], "utf8").trim(); console.log(require("node:crypto").createHash("sha256").update(token).digest("hex"))' "$token_file")
deploy_parameters=(EnableLambda=true EnablePublicEndpoint=true "BackendVersion=$backend_version" \
  "OpenRouterSecretArn=$secret_arn" "ExtensionTokenHash=$token_hash")

sam deploy --template-file "$aws_dir/.aws-sam/build/template.yaml" \
  --stack-name "$stack_name" --region "$region" --capabilities CAPABILITY_IAM \
  --resolve-s3 --no-confirm-changeset --no-fail-on-empty-changeset --parameter-overrides \
  "${deploy_parameters[@]}" "$@"


api_url=$(aws cloudformation describe-stacks --region "$region" --stack-name "$stack_name" \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue | [0]" --output text)

node "$aws_dir/configure-extension.mjs" "$api_url" "$token_file"
