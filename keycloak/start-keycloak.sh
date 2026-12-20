#!/usr/bin/env bash
set -euo pipefail

KEYCLOAK_HOME="${KEYCLOAK_HOME:-}"

if [[ -z "$KEYCLOAK_HOME" ]]; then
  echo "Set KEYCLOAK_HOME to your Keycloak installation directory." >&2
  exit 1
fi

SECRETS_FILE="$KEYCLOAK_HOME/.learnzy-local.env"

if [[ -f "$SECRETS_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$SECRETS_FILE"
  set +a
fi

exec "$KEYCLOAK_HOME/bin/kc.sh" start-dev \
  --http-port="${KEYCLOAK_PORT:-8080}" \
  --import-realm \
  --features=token-exchange
