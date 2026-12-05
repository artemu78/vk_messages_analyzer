#!/usr/bin/env bash
set -euo pipefail

: "${OPENROUTER_API_KEY:?Export OPENROUTER_API_KEY before running this script}"

curl --silent --show-error --fail-with-body --max-time 60 \
  https://openrouter.ai/api/v1/chat/completions \
  -H "Authorization: Bearer ${OPENROUTER_API_KEY}" \
  -H 'Content-Type: application/json' \
  --data '{
    "model": "openai/gpt-4o-mini",
    "messages": [{"role": "user", "content": "ping. Reply only pong."}],
    "max_completion_tokens": 16
  }'
printf '\n'
