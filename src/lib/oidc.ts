import crypto from "node:crypto";
import { cookies } from "next/headers";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  mapUserRow,
  sanitizeNextPath,
  shouldUseSecureCookie,
  type UserRow,
} from "@/lib/auth";
import { createId, createShareSlug, getDb, nowIso } from "@/lib/db";
import type { User } from "@/lib/types";

export const OIDC_STATE_COOKIE = "wishdeck_oidc_state";

export interface OidcConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  providerName: string;
}

interface OidcDiscoveryMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
  jwks_uri: string;
}

const MAX_JWKS_CACHE_ENTRIES = 16;

const discoveryCache = new Map<
  string,
  { metadata: OidcDiscoveryMetadata; expiresAt: number }
>();

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getRemoteJwks(jwksUri: string): ReturnType<typeof createRemoteJWKSet> {
  const cached = jwksCache.get(jwksUri);
  if (cached) {
    return cached;
  }
  if (jwksCache.size >= MAX_JWKS_CACHE_ENTRIES) {
    const oldestKey = jwksCache.keys().next().value;
    if (oldestKey !== undefined) {
      jwksCache.delete(oldestKey);
    }
  }
  const jwks = createRemoteJWKSet(new URL(jwksUri));
  jwksCache.set(jwksUri, jwks);
  return jwks;
}

export function getOidcConfig(): OidcConfig | null {
  const issuer = process.env.OIDC_ISSUER?.trim().replace(/\/+$/, "");
  const clientId = process.env.OIDC_CLIENT_ID?.trim();
  const clientSecret = process.env.OIDC_CLIENT_SECRET?.trim();
  if (!issuer || !clientId || !clientSecret) {
    return null;
  }
  return {
    issuer,
    clientId,
    clientSecret,
    providerName: process.env.OIDC_PROVIDER_NAME?.trim() || "Authentik",
  };
}

export async function discoverOidc(
  issuer: string
): Promise<OidcDiscoveryMetadata> {
  const cached = discoveryCache.get(issuer);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.metadata;
  }

  const res = await fetch(`${issuer}/.well-known/openid-configuration`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`OIDC discovery failed with HTTP ${res.status}`);
  }
  const metadata = (await res.json()) as OidcDiscoveryMetadata;
  if (
    !metadata.authorization_endpoint ||
    !metadata.token_endpoint ||
    !metadata.jwks_uri
  ) {
    throw new Error("OIDC discovery metadata missing required endpoints");
  }
  discoveryCache.set(issuer, {
    metadata,
    expiresAt: Date.now() + 60 * 60 * 1000,
  });
  return metadata;
}

export async function createOidcLoginRedirect(
  origin: string,
  nextPath: string
): Promise<string> {
  const config = getOidcConfig();
  if (!config) {
    throw new Error("OIDC is not configured");
  }
  const metadata = await discoverOidc(config.issuer);

  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  const state = crypto.randomBytes(24).toString("base64url");
  const nonce = crypto.randomBytes(24).toString("base64url");
  const safeNext = sanitizeNextPath(nextPath);

  const cookieStore = await cookies();
  const secure = await shouldUseSecureCookie();
  cookieStore.set(
    OIDC_STATE_COOKIE,
    JSON.stringify({ state, codeVerifier, nonce, nextPath: safeNext }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 600,
    }
  );

  const redirectUri = `${origin}/api/auth/oidc/callback`;
  const authUrl = new URL(metadata.authorization_endpoint);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", config.clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", "openid profile email");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("nonce", nonce);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");

  return authUrl.toString();
}

function generateUniqueUsername(preferred: string): string {
  const db = getDb();
  const base =
    preferred
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 18) || "user";
  let candidate = base.length >= 3 ? base : `${base}123`;
  let suffix = 1;
  while (
    db.prepare("SELECT 1 FROM users WHERE username = ?").get(candidate)
  ) {
    candidate = `${base.slice(0, 16)}_${suffix}`;
    suffix++;
  }
  return candidate;
}

export async function completeOidcCallback(
  code: string,
  state: string,
  origin: string
): Promise<{ user: User; nextPath: string }> {
  const config = getOidcConfig();
  if (!config) {
    throw new Error("OIDC is not configured");
  }

  const cookieStore = await cookies();
  const rawStateCookie = cookieStore.get(OIDC_STATE_COOKIE)?.value;
  cookieStore.delete(OIDC_STATE_COOKIE);
  if (!rawStateCookie) {
    throw new Error("Missing OIDC state cookie");
  }

  const saved = JSON.parse(rawStateCookie) as {
    state: string;
    codeVerifier: string;
    nonce: string;
    nextPath: string;
  };

  if (!saved.state || saved.state !== state) {
    throw new Error("OIDC state mismatch");
  }

  const metadata = await discoverOidc(config.issuer);
  const redirectUri = `${origin}/api/auth/oidc/callback`;

  const tokenBody = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code_verifier: saved.codeVerifier,
  });

  const tokenRes = await fetch(metadata.token_endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: tokenBody.toString(),
  });

  if (!tokenRes.ok) {
    throw new Error(`Token exchange failed with HTTP ${tokenRes.status}`);
  }

  const tokens = (await tokenRes.json()) as {
    id_token?: string;
    access_token?: string;
  };
  if (!tokens.id_token) {
    throw new Error("Token response missing id_token");
  }

  const jwks = getRemoteJwks(metadata.jwks_uri);
  const { payload } = await jwtVerify(tokens.id_token, jwks, {
    issuer: metadata.issuer,
    audience: config.clientId,
  });

  if (payload.nonce !== saved.nonce) {
    throw new Error("OIDC nonce mismatch");
  }

  let email = typeof payload.email === "string" ? payload.email : "";
  let emailVerified = payload.email_verified === true;
  let displayName =
    typeof payload.name === "string"
      ? payload.name
      : typeof payload.preferred_username === "string"
        ? payload.preferred_username
        : "";
  let preferredUsername =
    typeof payload.preferred_username === "string"
      ? payload.preferred_username
      : "";

  if (
    (!email || !displayName || payload.email_verified === undefined) &&
    tokens.access_token &&
    metadata.userinfo_endpoint
  ) {
    const infoRes = await fetch(metadata.userinfo_endpoint, {
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        Accept: "application/json",
      },
    });
    if (infoRes.ok) {
      const info = (await infoRes.json()) as Record<string, unknown>;
      if (!email && typeof info.email === "string") email = info.email;
      if (!emailVerified && info.email_verified === true) {
        emailVerified = true;
      }
      if (!displayName && typeof info.name === "string") displayName = info.name;
      if (!preferredUsername && typeof info.preferred_username === "string") {
        preferredUsername = info.preferred_username;
      }
    }
  }

  const sub = typeof payload.sub === "string" ? payload.sub : "";
  if (!sub) {
    throw new Error("OIDC token missing subject");
  }

  const scopedSub = `${config.issuer}::${sub}`;
  if (!email) {
    email = `${sub.replace(/[^a-zA-Z0-9._-]/g, "")}@oidc.local`;
  }
  if (!displayName) {
    displayName = preferredUsername || email.split("@")[0];
  }

  const db = getDb();
  let existing = db
    .prepare("SELECT * FROM users WHERE oidc_sub = ?")
    .get(scopedSub) as UserRow | undefined;

  if (!existing && email) {
    const emailMatch = db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email) as UserRow | undefined;
    if (emailMatch) {
      if (emailMatch.oidc_sub && emailMatch.oidc_sub !== scopedSub) {
        throw new Error("Account is already linked to another SSO identity");
      }
      if (!emailVerified) {
        throw new Error("Verified email required for SSO account linking");
      }
      if (emailMatch.oidc_sub === null) {
        db.prepare("UPDATE users SET oidc_sub = ?, updated_at = ? WHERE id = ?").run(
          scopedSub,
          nowIso(),
          emailMatch.id
        );
        existing = db
          .prepare("SELECT * FROM users WHERE id = ?")
          .get(emailMatch.id) as UserRow;
      } else {
        existing = emailMatch;
      }
    }
  }

  if (existing) {
    return {
      user: mapUserRow(existing),
      nextPath: sanitizeNextPath(saved.nextPath),
    };
  }

  // Create new OIDC user + starter wishlist atomically
  const userCountRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM users")
    .get() as { cnt: number };
  const role = userCountRow.cnt === 0 ? "admin" : "user";
  const userId = createId();
  const listId = createId();
  const now = nowIso();
  const username = generateUniqueUsername(
    preferredUsername || email.split("@")[0] || displayName
  );

  db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, email, username, display_name, password_hash, role, auth_provider, oidc_sub, default_list_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, ?, 'oidc', ?, NULL, ?, ?)`
    ).run(
      userId,
      email.toLowerCase(),
      username,
      displayName.slice(0, 80),
      role,
      scopedSub,
      now,
      now
    );

    db.prepare(
      `INSERT INTO lists (id, owner_id, title, description, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at, last_active_at)
       VALUES (?, ?, 'My Wishlist', 'Things I would love to receive or save for later.', 'general', 'cobalt', 'unlisted', ?, 1, 1, ?, ?, ?)`
    ).run(listId, userId, createShareSlug(), now, now, now);
  })();

  const created = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(userId) as UserRow;

  return {
    user: mapUserRow(created),
    nextPath: sanitizeNextPath(saved.nextPath),
  };
}
