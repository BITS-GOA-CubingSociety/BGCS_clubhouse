import { privateId } from "./http.mjs";

const googleIssuer = "https://accounts.google.com";
const googleAuthorizationUrl = `${googleIssuer}/o/oauth2/v2/auth`;
const googleTokenUrl = "https://oauth2.googleapis.com/token";
const googleKeysUrl = "https://www.googleapis.com/oauth2/v3/certs";
const googleCallbackPath = "/auth/google/callback";
const goaEmailDomain = "goa.bits-pilani.ac.in";
const defaultWorkspaceDomains = `${goaEmailDomain},bits-pilani.ac.in`;
const googleFlowLifetime = 600;
const googleSessionLifetime = 60 * 60 * 24;
const oauthTokenShape = /^[A-Za-z0-9_-]{43}$/u;
const hostShape = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/u;
const googleEncoder = new TextEncoder();
const googleDecoder = new TextDecoder("utf-8", { fatal: true });
let googleKeySet;

export function googleAuthSettings(env, { allowLoopback = false } = {}) {
  const clientId = env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? "";
  const emailDomains = exactDomains(env.BGCS_EMAIL_DOMAINS || goaEmailDomain);
  const workspaceDomains = exactDomains(env.GOOGLE_WORKSPACE_DOMAINS || defaultWorkspaceDomains);
  const origin = authOrigin(env.BGCS_PUBLIC_ORIGIN, allowLoopback);
  const organizers = (env.BGCS_ORGANIZER_EMAILS ?? "").split(",")
    .map((email) => email.trim().toLowerCase()).filter(Boolean);
  const configured = Boolean(origin && clientId.endsWith(".apps.googleusercontent.com") && clientSecret &&
    emailDomains.length && workspaceDomains.length);
  return { clientId, clientSecret, emailDomains, workspaceDomains, origin, organizers, configured };
}

function exactDomains(value) {
  const domains = value.split(",").map((domain) => domain.trim().toLowerCase());
  return domains.every((domain) => hostShape.test(domain)) ? [...new Set(domains)] : [];
}

function authOrigin(value, allowLoopback) {
  try {
    const url = new URL(value);
    const loopback = allowLoopback && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (!loopback && url.protocol !== "https:") return null;
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function googleAuthStatus(settings) {
  return { provider: "google", configured: settings.configured, domain: settings.emailDomains[0] ?? goaEmailDomain };
}

function authClock() {
  return Math.floor(Date.now() / 1000);
}

function encodeUrlBytes(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function decodeUrlBytes(value) {
  if (!/^[A-Za-z0-9_-]+$/u.test(value)) throw new Error("Invalid token encoding");
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (character) => character.charCodeAt(0));
}

function randomOAuthToken() {
  return encodeUrlBytes(crypto.getRandomValues(new Uint8Array(32)));
}

function authQuery(db, sql, ...args) {
  return db.prepare(sql).bind(...args);
}

function cookieName(settings, kind) {
  return `${settings.origin?.startsWith("https:") ? "__Host-" : ""}bgcs_google_${kind}`;
}

function authCookie(settings, kind, value, age) {
  const secure = settings.origin?.startsWith("https:") ? "; Secure" : "";
  return `${cookieName(settings, kind)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure}`;
}

function authCookieToken(request, settings, kind) {
  const prefix = `${cookieName(settings, kind)}=`;
  const matches = (request.headers.get("Cookie") ?? "").split(";")
    .map((part) => part.trim()).filter((part) => part.startsWith(prefix));
  const value = matches.length === 1 ? matches[0].slice(prefix.length) : "";
  return oauthTokenShape.test(value) ? value : null;
}

function googleReturnTo(value, siteOrigin, problem) {
  let target = new URL("/", siteOrigin);
  if (value?.startsWith("/") && value.length <= 1200 && !/[\\\x00-\x1f\x7f]/u.test(value)) {
    const candidate = new URL(value, siteOrigin);
    if (candidate.origin === siteOrigin && !candidate.pathname.startsWith("//") &&
      !/^\/(?:auth|api)(?:\/|$)/u.test(candidate.pathname)) target = candidate;
  }
  target.searchParams.delete("auth");
  if (problem) target.searchParams.set("auth", problem);
  return target.pathname + target.search + target.hash;
}

function authHeaders() {
  return new Headers({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
}

function authRedirect(location, cookies = []) {
  const headers = authHeaders();
  headers.set("Location", location);
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

async function startGoogleAuth(url, db, settings) {
  const returnTo = googleReturnTo(url.searchParams.get("return_to"), url.origin);
  if (!settings.configured || !db || settings.origin !== url.origin) {
    return authRedirect(googleReturnTo(returnTo, url.origin, "unavailable"));
  }

  const state = randomOAuthToken();
  const browser = randomOAuthToken();
  const verifier = randomOAuthToken();
  const nonce = randomOAuthToken();
  const now = authClock();
  const [stateHash, browserHash, challenge] = await Promise.all([
    privateId("google-state", state), privateId("google-browser", browser),
    crypto.subtle.digest("SHA-256", googleEncoder.encode(verifier)),
  ]);
  await db.batch([
    authQuery(db, "DELETE FROM google_oauth_flows WHERE expires_at <= ?", now),
    authQuery(db, `INSERT INTO google_oauth_flows (state_hash, browser_hash, verifier, nonce, return_to, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)`, stateHash, browserHash, verifier, nonce, returnTo, now + googleFlowLifetime),
  ]);

  const authorization = new URL(googleAuthorizationUrl);
  authorization.search = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: settings.origin + googleCallbackPath,
    response_type: "code",
    scope: "openid email",
    state,
    nonce,
    code_challenge: encodeUrlBytes(new Uint8Array(challenge)),
    code_challenge_method: "S256",
    hd: settings.workspaceDomains.length === 1 ? settings.workspaceDomains[0] : "*",
    prompt: "select_account",
  }).toString();
  return authRedirect(authorization.href, [authCookie(settings, "flow", browser, googleFlowLifetime)]);
}

async function readGoogleKeys(kid, now) {
  const cached = googleKeySet?.expiresAt > now && googleKeySet.keys.find((key) => key.kid === kid);
  if (cached) return cached;
  const response = await fetch(googleKeysUrl, { redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Google keys unavailable");
  const { keys } = await response.json();
  if (!Array.isArray(keys)) throw new Error("Google keys unavailable");
  const maxAge = Number(/(?:^|,)\s*max-age=(\d+)/iu.exec(response.headers.get("Cache-Control") ?? "")?.[1] ?? 0);
  const age = Math.max(0, Number(response.headers.get("Age")) || 0);
  googleKeySet = { keys, expiresAt: now + Math.max(0, Math.min(maxAge - age, 86400)) };
  return keys.find((key) => key.kid === kid);
}

async function verifyGoogleIdentity(token, settings, nonce) {
  if (typeof token !== "string" || token.length > 8192) throw new Error("Invalid Google token");
  const [header, payload, signature, extra] = token.split(".");
  if (!header || !payload || !signature || extra !== undefined) throw new Error("Invalid Google token");
  const jwtHeader = JSON.parse(googleDecoder.decode(decodeUrlBytes(header)));
  if (jwtHeader?.alg !== "RS256" || typeof jwtHeader.kid !== "string" || jwtHeader.crit !== undefined) {
    throw new Error("Unexpected token signing method");
  }
  const now = authClock();
  const jwk = await readGoogleKeys(jwtHeader.kid, now);
  if (jwk?.kty !== "RSA" || jwk.use !== "sig" || jwk.alg !== "RS256") throw new Error("Invalid Google signing key");
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["verify"]);
  if (!await crypto.subtle.verify(algorithm, key, decodeUrlBytes(signature), googleEncoder.encode(`${header}.${payload}`))) {
    throw new Error("Invalid Google signature");
  }

  const claims = JSON.parse(googleDecoder.decode(decodeUrlBytes(payload)));
  if (![googleIssuer, "accounts.google.com"].includes(claims?.iss) || claims.aud !== settings.clientId ||
    (claims.azp !== undefined && claims.azp !== settings.clientId) || !Number.isInteger(claims.exp) ||
    claims.exp <= now || !Number.isInteger(claims.iat) || claims.iat > now + 60 || claims.iat >= claims.exp ||
    (claims.nbf !== undefined && (!Number.isInteger(claims.nbf) || claims.nbf > now + 60)) ||
    claims.nonce !== nonce || typeof claims.sub !== "string" || claims.sub.length < 1 || claims.sub.length > 255) {
    throw new Error("Invalid Google claims");
  }

  const email = typeof claims.email === "string" ? claims.email.toLowerCase() : "";
  const emailDomain = /^[^@\s]+@([^@\s]+)$/u.exec(email)?.[1];
  const workspaceDomain = typeof claims.hd === "string" ? claims.hd.toLowerCase() : "";
  if (claims.email_verified !== true || !settings.emailDomains.includes(emailDomain) ||
    !settings.workspaceDomains.includes(workspaceDomain)) return null;
  return { subject: claims.sub, email, emailDomain, workspaceDomain };
}

async function exchangeGoogleCode(code, verifier, settings) {
  const response = await fetch(googleTokenUrl, {
    method: "POST",
    body: new URLSearchParams({
      code,
      code_verifier: verifier,
      client_id: settings.clientId,
      client_secret: settings.clientSecret,
      redirect_uri: settings.origin + googleCallbackPath,
      grant_type: "authorization_code",
    }),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Google authorization failed");
  return (await response.json()).id_token;
}

async function finishGoogleAuth(request, url, db, settings) {
  if (!settings.configured || !db || settings.origin !== url.origin) {
    return authRedirect("/?auth=unavailable");
  }

  const clearedFlow = authCookie(settings, "flow", "", 0);
  const state = url.searchParams.get("state");
  const browser = authCookieToken(request, settings, "flow");
  if (!oauthTokenShape.test(state ?? "") || !browser) {
    return authRedirect("/?auth=expired");
  }

  const [stateHash, browserHash] = await Promise.all([privateId("google-state", state), privateId("google-browser", browser)]);
  const flow = await authQuery(db, `DELETE FROM google_oauth_flows
    WHERE state_hash = ? AND browser_hash = ? AND expires_at > ? RETURNING verifier, nonce, return_to`,
    stateHash, browserHash, authClock()).first();
  if (!flow) return authRedirect("/?auth=expired");
  const back = (problem) => authRedirect(googleReturnTo(flow.return_to, settings.origin, problem), [clearedFlow]);

  const error = url.searchParams.get("error");
  if (error) return back(error === "access_denied" ? "cancelled" : "failed");
  const code = url.searchParams.get("code");
  if (!code || code.length > 2048) return back("failed");

  let user;
  try {
    user = await verifyGoogleIdentity(await exchangeGoogleCode(code, flow.verifier, settings), settings, flow.nonce);
  } catch {
    return back("failed");
  }
  if (!user) return back("campus-only");

  const token = randomOAuthToken();
  const previous = authCookieToken(request, settings, "session");
  const [sessionHash, userId, emailHash] = await Promise.all([
    privateId("google-session", token), privateId("google", user.subject), privateId("google-email", user.email),
  ]);
  const now = authClock();
  const mutations = [authQuery(db, "DELETE FROM google_sessions WHERE expires_at <= ?", now)];
  if (previous) mutations.push(authQuery(db, "DELETE FROM google_sessions WHERE session_hash = ?", await privateId("google-session", previous)));
  mutations.push(authQuery(db, `INSERT INTO google_sessions
    (session_hash, user_id, email_hash, email_domain, workspace_domain, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)`, sessionHash, userId, emailHash, user.emailDomain, user.workspaceDomain, now + googleSessionLifetime));
  await db.batch(mutations);

  return authRedirect(googleReturnTo(flow.return_to, settings.origin),
    [clearedFlow, authCookie(settings, "session", token, googleSessionLifetime)]);
}

export async function googleIdentity(request, db, settings) {
  if (!settings.configured || !db || settings.origin !== new URL(request.url).origin) return null;
  const token = authCookieToken(request, settings, "session");
  if (!token) return null;
  const session = await authQuery(db, `SELECT user_id, email_hash, email_domain, workspace_domain
    FROM google_sessions WHERE session_hash = ? AND expires_at > ?`, await privateId("google-session", token), authClock()).first();
  if (!session || !settings.emailDomains.includes(session.email_domain) ||
    !settings.workspaceDomains.includes(session.workspace_domain)) return null;
  const organizerHashes = await Promise.all(settings.organizers.map((email) => privateId("google-email", email)));
  return { id: session.user_id, canManageEvents: organizerHashes.includes(session.email_hash) };
}

async function logoutGoogle(request, url, db, settings) {
  if (request.headers.get("Origin") !== url.origin || settings.origin !== url.origin) {
    return Response.json({ error: "Sign out from the clubhouse." }, { status: 403, headers: authHeaders() });
  }
  const token = authCookieToken(request, settings, "session");
  if (token && db) await authQuery(db, "DELETE FROM google_sessions WHERE session_hash = ?", await privateId("google-session", token)).run();
  const headers = authHeaders();
  headers.append("Set-Cookie", authCookie(settings, "session", "", 0));
  headers.append("Set-Cookie", authCookie(settings, "flow", "", 0));
  return Response.json({ signedOut: true }, { headers });
}

export async function handleGoogleAuth(request, db, settings) {
  const url = new URL(request.url);
  const actions = {
    "/auth/google": { method: "GET", run: () => startGoogleAuth(url, db, settings) },
    [googleCallbackPath]: { method: "GET", run: () => finishGoogleAuth(request, url, db, settings) },
    "/auth/logout": { method: "POST", run: () => logoutGoogle(request, url, db, settings) },
  };
  const action = actions[url.pathname];
  if (!action) return new Response("Page not found", { status: 404, headers: authHeaders() });
  if (request.method !== action.method) {
    const headers = authHeaders();
    headers.set("Allow", action.method);
    return new Response("Method not allowed", { status: 405, headers });
  }
  try {
    return await action.run();
  } catch {
    if (url.pathname === "/auth/logout") {
      return Response.json({ error: "Sign-out is temporarily unavailable." }, { status: 503, headers: authHeaders() });
    }
    return authRedirect(googleReturnTo(url.searchParams.get("return_to"), url.origin, "unavailable"));
  }
}
