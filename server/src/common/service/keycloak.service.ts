import crypto from "crypto";
import jwt, { JwtHeader } from "jsonwebtoken";
import { injectable } from "inversify";
import { RoleType, roleList } from "../../0.logindetail/0.model";

export interface KeycloakTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in: number;
  token_type: string;
}

export interface KeycloakPasswordGrantResult {
  ok: boolean;
  requiresPasswordChange?: boolean;
  error?: string;
  tokens?: KeycloakTokenResponse;
}

export interface VerifiedKeycloakToken {
  sub: string;
  preferred_username?: string;
  name?: string;
  email?: string;
  realm_access?: { roles?: string[] };
  role?: RoleType;
  exp?: number;
  iat?: number;
}

interface JwkKey {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

@injectable()
export class KeycloakService {
  private adminToken: string | null = null;
  private adminTokenExpiresAt = 0;

  private jwksCache: Map<string, string> = new Map();
  private jwksFetchedAt = 0;
  private readonly JWKS_TTL_MS = 10 * 60 * 1000;

  get baseUrl(): string {
    return (process.env.KEYCLOAK_BASE_URL || "http://localhost:8080").replace(/\/+$/, "");
  }

  get realm(): string {
    return process.env.KEYCLOAK_REALM || "learnzy";
  }

  get issuerUrl(): string {
    return `${this.baseUrl}/realms/${this.realm}`;
  }

  private get backendClientId(): string {
    return process.env.KEYCLOAK_BACKEND_CLIENT_ID || "learnzy-backend";
  }

  private get backendClientSecret(): string {
    const secret = process.env.KEYCLOAK_BACKEND_CLIENT_SECRET;
    if (!secret) {
      throw new Error("KEYCLOAK_BACKEND_CLIENT_SECRET is not configured");
    }
    return secret;
  }

  private get appClientId(): string {
    return process.env.KEYCLOAK_APP_CLIENT_ID || "learnzy-app";
  }

  private get appClientSecret(): string {
    const secret = process.env.KEYCLOAK_APP_CLIENT_SECRET;
    if (!secret) {
      throw new Error("KEYCLOAK_APP_CLIENT_SECRET is not configured");
    }
    return secret;
  }

  private async getAdminAccessToken(): Promise<string> {
    if (this.adminToken && Date.now() < this.adminTokenExpiresAt - 15000) {
      return this.adminToken;
    }

    const tokenUrl = `${this.issuerUrl}/protocol/openid-connect/token`;
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: this.backendClientId,
      client_secret: this.backendClientSecret,
      scope: "kc-admin-api",
    });

    const resp = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Keycloak admin token request failed (${resp.status}): ${text}`);
    }

    const data = (await resp.json()) as { access_token: string; expires_in: number };
    this.adminToken = data.access_token;
    this.adminTokenExpiresAt = Date.now() + (data.expires_in || 60) * 1000;
    return this.adminToken;
  }

  private async adminRequest(
    path: string,
    options: RequestInit = {}
  ): Promise<Response> {
    const token = await this.getAdminAccessToken();
    const url = `${this.baseUrl}/admin/realms/${this.realm}${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...((options.headers as Record<string, string>) || {}),
    };
    return fetch(url, { ...options, headers });
  }

  /**
   * Creates a Student or Teacher account in Keycloak with username = 6-digit ID,
   * initial password = phone number, required UPDATE_PASSWORD action, and existing role.
   */
  async createUser(params: {
    uniqueLoginId: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    initialPassword: string;
    role: "student" | "teacher";
  }): Promise<string> {
    const payload: Record<string, unknown> = {
      username: params.uniqueLoginId,
      firstName: params.firstName,
      lastName: params.lastName,
      enabled: true,
      emailVerified: true,
      requiredActions: ["UPDATE_PASSWORD"],
      credentials: [
        {
          type: "password",
          value: params.initialPassword,
          temporary: true,
        },
      ],
      attributes: {
        learnzyRole: [params.role],
        mustChangePassword: ["true"],
      },
    };

    if (params.email) {
      payload.email = params.email;
    }

    const resp = await this.adminRequest("/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    if (resp.status !== 201) {
      const text = await resp.text();
      throw new Error(`Failed to create Keycloak user (${resp.status}): ${text}`);
    }

    const location = resp.headers.get("location") || "";
    const keycloakUserId = location.split("/").pop();
    if (!keycloakUserId) {
      throw new Error("Keycloak did not return created user ID");
    }

    try {
      await this.assignRealmRole(keycloakUserId, params.role);
    } catch (err) {
      await this.deleteUser(keycloakUserId).catch(() => undefined);
      throw err;
    }

    return keycloakUserId;
  }

  async assignRealmRole(keycloakUserId: string, roleName: RoleType): Promise<void> {
    const roleResp = await this.adminRequest(`/roles/${encodeURIComponent(roleName)}`, {
      method: "GET",
    });
    if (!roleResp.ok) {
      throw new Error(`Keycloak role '${roleName}' not found (${roleResp.status})`);
    }
    const roleRep = await roleResp.json();

    const mapResp = await this.adminRequest(
      `/users/${encodeURIComponent(keycloakUserId)}/role-mappings/realm`,
      {
        method: "POST",
        body: JSON.stringify([roleRep]),
      }
    );
    if (!mapResp.ok) {
      const text = await mapResp.text();
      throw new Error(`Failed to assign role '${roleName}' (${mapResp.status}): ${text}`);
    }
  }

  async updateUserProfile(
    keycloakUserId: string,
    updates: { firstName?: string; lastName?: string; email?: string | null; enabled?: boolean }
  ): Promise<void> {
    const getResp = await this.adminRequest(`/users/${encodeURIComponent(keycloakUserId)}`, {
      method: "GET",
    });
    if (!getResp.ok) {
      throw new Error(`Failed to fetch Keycloak user (${getResp.status})`);
    }
    const current = (await getResp.json()) as Record<string, unknown>;
    const merged: Record<string, unknown> = { ...current };
    if (updates.firstName !== undefined) merged.firstName = updates.firstName;
    if (updates.lastName !== undefined) merged.lastName = updates.lastName;
    if (updates.email !== undefined) merged.email = updates.email || undefined;
    if (updates.enabled !== undefined) merged.enabled = updates.enabled;

    const putResp = await this.adminRequest(`/users/${encodeURIComponent(keycloakUserId)}`, {
      method: "PUT",
      body: JSON.stringify(merged),
    });
    if (!putResp.ok) {
      const text = await putResp.text();
      throw new Error(`Failed to update Keycloak user (${putResp.status}): ${text}`);
    }
  }

  async setUserEnabled(keycloakUserId: string, enabled: boolean): Promise<void> {
    await this.updateUserProfile(keycloakUserId, { enabled });
    if (!enabled) {
      await this.logoutUser(keycloakUserId).catch(() => undefined);
    }
  }

  async setUserPassword(
    keycloakUserId: string,
    newPassword: string,
    temporary: boolean
  ): Promise<void> {
    const resetResp = await this.adminRequest(
      `/users/${encodeURIComponent(keycloakUserId)}/reset-password`,
      {
        method: "PUT",
        body: JSON.stringify({
          type: "password",
          value: newPassword,
          temporary,
        }),
      }
    );

    if (!resetResp.ok) {
      const text = await resetResp.text();
      throw new Error(`Failed to update password in Keycloak (${resetResp.status}): ${text}`);
    }

    // Keep requiredActions consistent with temporary flag
    const getResp = await this.adminRequest(`/users/${encodeURIComponent(keycloakUserId)}`, {
      method: "GET",
    });
    if (getResp.ok) {
      const current = (await getResp.json()) as Record<string, any>;
      const actions = new Set<string>(Array.isArray(current.requiredActions) ? current.requiredActions : []);
      if (temporary) {
        actions.add("UPDATE_PASSWORD");
      } else {
        actions.delete("UPDATE_PASSWORD");
      }
      const attributes = {
        ...(current.attributes || {}),
        mustChangePassword: [temporary ? "true" : "false"],
      };
      await this.adminRequest(`/users/${encodeURIComponent(keycloakUserId)}`, {
        method: "PUT",
        body: JSON.stringify({
          ...current,
          requiredActions: Array.from(actions),
          attributes,
        }),
      });
    }
  }

  async logoutUser(keycloakUserId: string): Promise<void> {
    const resp = await this.adminRequest(
      `/users/${encodeURIComponent(keycloakUserId)}/logout`,
      { method: "POST" }
    );
    if (!resp.ok && resp.status !== 204) {
      const text = await resp.text();
      throw new Error(`Failed to revoke Keycloak sessions (${resp.status}): ${text}`);
    }
  }

  async deleteUser(keycloakUserId: string): Promise<void> {
    const resp = await this.adminRequest(`/users/${encodeURIComponent(keycloakUserId)}`, {
      method: "DELETE",
    });
    if (!resp.ok && resp.status !== 404) {
      const text = await resp.text();
      throw new Error(`Failed to delete Keycloak user (${resp.status}): ${text}`);
    }
  }

  /**
   * Authenticates username/password against Keycloak via Direct Access Grant.
   * All secrets stay strictly server-side.
   */
  async authenticateWithPassword(
    username: string,
    password: string
  ): Promise<KeycloakPasswordGrantResult> {
    const tokenUrl = `${this.issuerUrl}/protocol/openid-connect/token`;
    const body = new URLSearchParams({
      grant_type: "password",
      client_id: this.appClientId,
      client_secret: this.appClientSecret,
      username,
      password,
    });

    const resp = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    const data = (await resp.json()) as any;
    if (resp.ok && data.access_token) {
      return { ok: true, tokens: data as KeycloakTokenResponse };
    }

    const desc = String(data.error_description || "");
    if (data.error === "invalid_grant" && desc.toLowerCase().includes("not fully set up")) {
      return {
        ok: false,
        requiresPasswordChange: true,
        error: "Password change required on first login",
      };
    }

    return {
      ok: false,
      error: desc || data.error || "Invalid credentials",
    };
  }

  /**
   * Exchanges a valid refresh token for fresh access/refresh tokens via Keycloak.
   */
  async refreshTokens(refreshToken: string): Promise<KeycloakTokenResponse | null> {
    const tokenUrl = `${this.issuerUrl}/protocol/openid-connect/token`;
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: this.appClientId,
      client_secret: this.appClientSecret,
      refresh_token: refreshToken,
    });

    const resp = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!resp.ok) {
      return null;
    }

    return (await resp.json()) as KeycloakTokenResponse;
  }

  private async fetchJwks(force = false): Promise<Map<string, string>> {
    if (!force && this.jwksCache.size > 0 && Date.now() - this.jwksFetchedAt < this.JWKS_TTL_MS) {
      return this.jwksCache;
    }

    const jwksUrl = `${this.issuerUrl}/protocol/openid-connect/certs`;
    const resp = await fetch(jwksUrl);
    if (!resp.ok) {
      throw new Error(`Failed to fetch Keycloak JWKS (${resp.status})`);
    }

    const data = (await resp.json()) as { keys: JwkKey[] };
    const nextCache = new Map<string, string>();
    for (const key of data.keys || []) {
      if (key.kty === "RSA" && key.kid && key.n && key.e) {
        const publicKey = crypto.createPublicKey({
          key: key as any,
          format: "jwk",
        });
        nextCache.set(key.kid, publicKey.export({ type: "spki", format: "pem" }).toString());
      }
    }

    this.jwksCache = nextCache;
    this.jwksFetchedAt = Date.now();
    return this.jwksCache;
  }

  /**
   * Verifies a Keycloak RS256 access token using cached realm JWKS.
   */
  async verifyAccessToken(token: string): Promise<VerifiedKeycloakToken | null> {
    try {
      const decodedHeader = jwt.decode(token, { complete: true }) as { header?: JwtHeader } | null;
      const kid = decodedHeader?.header?.kid;
      if (!kid || decodedHeader?.header?.alg !== "RS256") {
        return null;
      }

      let keys = await this.fetchJwks(false);
      let pem = keys.get(kid);
      if (!pem) {
        keys = await this.fetchJwks(true);
        pem = keys.get(kid);
      }
      if (!pem) {
        return null;
      }

      const payload = jwt.verify(token, pem, {
        algorithms: ["RS256"],
        issuer: this.issuerUrl,
      }) as VerifiedKeycloakToken;

      const realmRoles = payload.realm_access?.roles || [];
      const matchedRole = roleList.find((r) => realmRoles.includes(r));
      if (matchedRole) {
        payload.role = matchedRole;
      }
      return payload;
    } catch {
      return null;
    }
  }
}
