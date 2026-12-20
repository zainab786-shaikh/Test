#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
KEYCLOAK_HOME="${KEYCLOAK_HOME:-}"
SERVER_ENV="$REPO_ROOT/server/.env"
TEMPLATE="$SCRIPT_DIR/learnzy-realm.template.json"
IMPORT_DIR="$KEYCLOAK_HOME/data/import"
SECRETS_FILE="$KEYCLOAK_HOME/.learnzy-local.env"

if [[ -z "$KEYCLOAK_HOME" ]]; then
  echo "Set KEYCLOAK_HOME to your Keycloak installation directory." >&2
  exit 1
fi

if [[ ! -x "$KEYCLOAK_HOME/bin/kc.sh" ]]; then
  echo "Keycloak not found at $KEYCLOAK_HOME. Install Keycloak first." >&2
  exit 1
fi

gen_secret() {
  openssl rand -hex 24
}

# Reuse existing generated secrets if present so restarts stay consistent
if [[ -f "$SECRETS_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$SECRETS_FILE"
fi

KC_ADMIN_USER="${KC_BOOTSTRAP_ADMIN_USERNAME:-kcadmin}"
KC_ADMIN_PASS="${KC_BOOTSTRAP_ADMIN_PASSWORD:-$(gen_secret)}"
KC_BACKEND_SECRET="${KEYCLOAK_BACKEND_CLIENT_SECRET:-$(gen_secret)}"
KC_APP_SECRET="${KEYCLOAK_APP_CLIENT_SECRET:-$(gen_secret)}"
AADHAAR_ENC_KEY="${AADHAAR_ENCRYPTION_KEY:-$(openssl rand -hex 32)}"
AADHAAR_HMAC_KEY="${AADHAAR_HMAC_KEY:-$(openssl rand -hex 32)}"
KEYCLOAK_PORT="${KEYCLOAK_PORT:-8080}"
KEYCLOAK_BASE_URL="http://localhost:${KEYCLOAK_PORT}"

umask 077
cat > "$SECRETS_FILE" <<EOF
KC_BOOTSTRAP_ADMIN_USERNAME=$KC_ADMIN_USER
KC_BOOTSTRAP_ADMIN_PASSWORD=$KC_ADMIN_PASS
KEYCLOAK_PORT=$KEYCLOAK_PORT
KEYCLOAK_BASE_URL=$KEYCLOAK_BASE_URL
KEYCLOAK_REALM=learnzy
KEYCLOAK_BACKEND_CLIENT_ID=learnzy-backend
KEYCLOAK_BACKEND_CLIENT_SECRET=$KC_BACKEND_SECRET
KEYCLOAK_APP_CLIENT_ID=learnzy-app
KEYCLOAK_APP_CLIENT_SECRET=$KC_APP_SECRET
AADHAAR_ENCRYPTION_KEY=$AADHAAR_ENC_KEY
AADHAAR_HMAC_KEY=$AADHAAR_HMAC_KEY
EOF

mkdir -p "$IMPORT_DIR"
node -e '
const fs = require("fs");
let raw = fs.readFileSync(process.argv[1], "utf8");
raw = raw.replace("__KEYCLOAK_BACKEND_CLIENT_SECRET__", process.argv[2]);
raw = raw.replace("__KEYCLOAK_APP_CLIENT_SECRET__", process.argv[3]);
fs.writeFileSync(process.argv[4], raw, { mode: 0o600 });
' "$TEMPLATE" "$KC_BACKEND_SECRET" "$KC_APP_SECRET" "$IMPORT_DIR/learnzy-realm.json"

upsert_env() {
  local key="$1"
  local value="$2"
  if grep -q "^${key}=" "$SERVER_ENV"; then
    node -e '
      const fs = require("fs");
      const [file, k, v] = process.argv.slice(1);
      const lines = fs.readFileSync(file, "utf8").split("\n").map(l => l.startsWith(k + "=") ? `${k}=${v}` : l);
      fs.writeFileSync(file, lines.join("\n"));
    ' "$SERVER_ENV" "$key" "$value"
  else
    printf "\n%s=%s" "$key" "$value" >> "$SERVER_ENV"
  fi
}

upsert_env "KEYCLOAK_BASE_URL" "$KEYCLOAK_BASE_URL"
upsert_env "KEYCLOAK_REALM" "learnzy"
upsert_env "KEYCLOAK_BACKEND_CLIENT_ID" "learnzy-backend"
upsert_env "KEYCLOAK_BACKEND_CLIENT_SECRET" "$KC_BACKEND_SECRET"
upsert_env "KEYCLOAK_APP_CLIENT_ID" "learnzy-app"
upsert_env "KEYCLOAK_APP_CLIENT_SECRET" "$KC_APP_SECRET"
upsert_env "AADHAAR_ENCRYPTION_KEY" "$AADHAAR_ENC_KEY"
upsert_env "AADHAAR_HMAC_KEY" "$AADHAAR_HMAC_KEY"

echo "Generated local Keycloak realm import at $IMPORT_DIR/learnzy-realm.json"
echo "Updated $SERVER_ENV with Keycloak and Aadhaar crypto configuration (existing Admin & DB vars preserved)."
echo "Local Keycloak admin credentials stored in $SECRETS_FILE"

# Post-start Keycloak role & scope helper (run once after Keycloak starts):
#   kcadm.sh config credentials --server http://localhost:8080 --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD"
#   kcadm.sh add-roles -r learnzy --uusername service-account-learnzy-backend --cclientid realm-management --rolename manage-users --rolename view-users --rolename query-users --rolename view-realm
#   kcadm.sh update clients/<learnzy-backend-uuid>/default-client-scopes/<kc-admin-api-scope-uuid> -r learnzy
