# LearnZy Local Keycloak Setup & Security Notes

## Architecture Summary
- **Existing Admin / Principal Authentication (UNCHANGED):**
  - Endpoint: `POST /v1/logindetail/validate`
  - Storage: `tenanta.logindetail` (bcrypt-verified, existing roles `admin | principal | teacher | student | parent`)
  - Token: HS256 JWT signed with `JWT_SECRET`
- **Student & Teacher Authentication (Keycloak 26.8.3):**
  - Runtime: standalone Quarkus distribution at `$KEYCLOAK_HOME` (runs on installed Temurin OpenJDK 17 — no Docker needed)
  - Realm: `learnzy` (`http://localhost:8080/realms/learnzy`)
  - Username: globally unique 6-digit numeric ID generated on Admin registration
  - Initial password: registered phone number (`temporary: true`, `UPDATE_PASSWORD` required action)
  - Backend Admin Client: `learnzy-backend` (service account with `kc-admin-api` scope and least-privilege `realm-management` roles: `manage-users`, `view-users`, `query-users`, `view-realm`)
  - Application Auth Client: `learnzy-app` (confidential client called strictly by backend — zero secrets exposed in Angular)
  - Tokens: RS256 JWT verified via realm JWKS (`http://localhost:8080/realms/learnzy/protocol/openid-connect/certs`)
  - Database: **PostgreSQL only** (`tenanta` schema, Sequelize 6.37.5, additive migration `server/migrations/001_extend_auth_students_teachers.js`)

## Compatibility Notes Found & Handled
1. **Keycloak 26.8.3 + OpenJDK 17:** Officially compatible (`maven.compiler.release=17`).
2. **Keycloak 26.8.3 `kc-admin-api` scope:** Service-account Admin REST API tokens require the `kc-admin-api` client scope; both `learnzy-realm.template.json` and `KeycloakService` include it.
3. **Initial password = phone number vs password policy:** Keycloak realm policy is set to `length(8) and digits(1)` so numeric phone numbers succeed at registration. Stronger policy (min 8 chars + uppercase + lowercase + digit, not equal to phone number) is enforced on the backend for first-login password change, Forgot Password, and Change Password.
4. **Forced first-login password change:** Empirically verified against Keycloak 26.8.3 — Direct Access Grant verifies the password **before** returning `"Account is not fully set up"`. Only after that check passes does LearnZy issue a 5-minute single-purpose `passwordChangeToken`.

## Starting All Services Locally
1. **Start PostgreSQL** using your local PostgreSQL installation.
   ```bash
   brew services start postgresql@15
   ```
2. **Run additive PostgreSQL migration** (idempotent, preserves all existing data & Admin account):
   ```bash
   cd server
   npm run build
   npm run migrate
   ```
3. **Set `KEYCLOAK_HOME`** to your Keycloak installation and configure the local realm:
   ```bash
   export KEYCLOAK_HOME=/path/to/keycloak
   ./keycloak/setup-local-keycloak.sh
   ```
4. **Start Keycloak** (if not already running):
   ```bash
   ./keycloak/start-keycloak.sh
   ```
5. **Start LearnZy backend:**
   ```bash
   cd server
   npm start
   ```
6. **Start LearnZy frontend:**
   ```bash
   cd client
   npm start
   ```

## Security & Residual Risk Notice (Aadhaar Recovery)
- Aadhaar numbers are **never stored in plaintext** for new accounts, **never returned in API responses**, and **never logged**.
- Stored values use **AES-256-GCM** (`aadhaar_encrypted`) with an external key (`AADHAAR_ENCRYPTION_KEY` in `server/.env`) and **HMAC-SHA256** (`aadhaar_hmac`) with an external key (`AADHAAR_HMAC_KEY`) compared via `crypto.timingSafeEqual`.
- Recovery endpoints are protected with IP rate limiting (`429 Too Many Requests`), generic error messages (no user enumeration), and per-account lockout (5 failed attempts → 15-minute lockout).
- **Residual risk:** Matching an Aadhaar number alone is **not equivalent to UIDAI-verified Aadhaar authentication**, because an Aadhaar number can be known or exposed to third parties (family members, documents, etc.). Treat this recovery workflow as a lower-assurance convenience mechanism and consider adding stronger verification (verified email/SMS/in-person Admin reset) for high-security deployments.
