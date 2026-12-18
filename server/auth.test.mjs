import assert from "node:assert/strict";
import test from "node:test";
import { createVercelHandler } from "./vercel-handler.mjs";
import { openDatabase } from "./database.mjs";

const base = "https://cubing.example";
const client = "test-client.apps.googleusercontent.com";
const student = "cuber@goa.bits-pilani.ac.in";
const config = {
  BGCS_PUBLIC_ORIGIN: base,
  BGCS_ORGANIZER_EMAILS: student,
  GOOGLE_OAUTH_CLIENT_ID: client,
  GOOGLE_OAUTH_CLIENT_SECRET: "test-only-secret",
};
const tokenEndpoint = "https://oauth2.googleapis.com/token";
const keyEndpoint = "https://www.googleapis.com/oauth2/v3/certs";
const signatureAlgorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

const cookies = (response) => response.headers.getSetCookie().map((cookie) => cookie.split(";", 1)[0]);
const authStatus = (response) => new URL(response.headers.get("Location"), base).searchParams.get("auth");
const b64json = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

function makeRequest(path, options = {}) {
  return new Request(base + path, options);
}

test("Vercel gateway enforces campus Google OAuth, session revocation and campus event visibility", async (t) => {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  const env = { ...config };
  const handler = createVercelHandler(env, () => db);
  const request = (path, options) => {
    const url = new URL(path, base);
    url.searchParams.set("__bgcs_route", url.pathname);
    url.pathname = "/api/clubhouse";
    return handler(makeRequest(url.pathname + url.search, options));
  };

  const keys = await crypto.subtle.generateKey({
    ...signatureAlgorithm, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]),
  }, true, ["sign", "verify"]);
  const jwk = { ...await crypto.subtle.exportKey("jwk", keys.publicKey), kid: "fixture-key", use: "sig" };
  const codeEntries = new Map();
  let codeCounter = 0;
  let exchanges = 0;

  t.mock.method(globalThis, "fetch", async (url, options = {}) => {
    if (url === keyEndpoint) return Response.json({ keys: [jwk] }, { headers: { "Cache-Control": "public, max-age=60" } });
    assert.equal(url, tokenEndpoint);
    exchanges += 1;
    const verifier = options.body.get("code_verifier");
    const actualChallenge = await crypto.subtle.digest("SHA-256", Buffer.from(verifier));
    const example = codeEntries.get(options.body.get("code"));
    assert.equal(Buffer.from(actualChallenge).toString("base64url"), example.challenge);
    assert.equal(options.body.get("client_secret"), config.GOOGLE_OAUTH_CLIENT_SECRET);
    assert.equal(options.body.get("redirect_uri"), base + "/auth/google/callback");

    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: "https://accounts.google.com", aud: client, iat: now, exp: now + 3600,
      email: student, email_verified: true, hd: "bits-pilani.ac.in", sub: "test-cuber",
      nonce: example.nonce, ...example.changes,
    };
    const message = `${b64json({ alg: "RS256", kid: jwk.kid, typ: "JWT" })}.${b64json(claims)}`;
    const signature = Buffer.from(await crypto.subtle.sign(signatureAlgorithm, keys.privateKey, Buffer.from(message)));
    if (example.invalidSignature) signature[0] ^= 1;
    return Response.json({ id_token: `${message}.${signature.toString("base64url")}` });
  });

  async function begin(returnTo = "/#events", changes = {}, invalidSignature = false) {
    const start = await request(`/auth/google?return_to=${encodeURIComponent(returnTo)}`);
    const params = new URL(start.headers.get("Location")).searchParams;
    assert.equal(start.status, 303);
    assert.equal(params.get("hd"), "*");
    assert.equal(params.get("scope"), "openid email");
    assert.equal(params.get("code_challenge_method"), "S256");
    assert.match(start.headers.getSetCookie()[0], /^__Host-bgcs_google_flow=.*HttpOnly.*SameSite=Lax.*Secure/u);
    const code = `code-${++codeCounter}`;
    const state = params.get("state");
    codeEntries.set(code, { nonce: params.get("nonce"), challenge: params.get("code_challenge"), changes, invalidSignature });
    return { code, state, cookie: cookies(start)[0] };
  }

  const callback = (flow, cookie = flow.cookie) => request(`/auth/google/callback?code=${flow.code}&state=${flow.state}`,
    { headers: { Cookie: cookie } });

  const unauthorized = await request("/api/profile", {
    headers: { "oai-authenticated-user-id": "sites-user", "oai-authenticated-user-email": student },
  });
  assert.deepEqual(await unauthorized.json(), {
    viewer: null, requiresSignIn: true, auth: { provider: "google", configured: true, domain: "goa.bits-pilani.ac.in" },
  });
  assert.equal((await request("/api/profile", { method: "POST", body: '{"name":"Guest"}' })).status, 401);
  const guestEvents = await (await request("/api/events")).json();
  assert.ok(guestEvents.events.length > 0);
  assert.ok(guestEvents.events.every((event) => event.audience === "open"));

  const flow = await begin("/#records?category=3x3");
  assert.equal(authStatus(await callback(flow, "")), "expired");
  assert.equal(exchanges, 0);
  const signedIn = await callback(flow);
  assert.equal(signedIn.headers.get("Location"), "/#records?category=3x3");
  const session = cookies(signedIn)[1];
  assert.match(signedIn.headers.getSetCookie()[1], /^__Host-bgcs_google_session=.*HttpOnly.*SameSite=Lax.*Secure/u);
  assert.equal(authStatus(await callback(flow)), "expired");
  assert.equal(exchanges, 1);

  const profile = await (await request("/api/profile", {
    method: "POST", headers: { Cookie: session, Origin: base }, body: '{"name":"Coast Cuber"}',
  })).json();
  assert.equal(profile.viewer.name, "Coast Cuber");
  assert.ok(profile.viewer.id.startsWith("google:"));
  assert.equal(Object.hasOwn(profile.viewer, "email"), false);
  const memberEvents = await (await request("/api/events", { headers: { Cookie: session } })).json();
  assert.equal(memberEvents.canManageEvents, true);
  assert.ok(memberEvents.events.some((event) => event.audience === "campus"));
  const updatedEnv = { ...env, BGCS_ORGANIZER_EMAILS: `different-${student}` };
  const updatedEvents = await createVercelHandler(updatedEnv, () => db)(makeRequest("/api/events", { headers: { Cookie: session } }));
  assert.equal((await updatedEvents.json()).canManageEvents, false);

  const activity = await request("/api/activity/recall-attempts/real-session", {
    method: "PUT", headers: { Cookie: session, Origin: base },
    body: JSON.stringify({ id: "real-session", caseName: "Sune", correct: true, timestamp: Date.now() }),
  });
  assert.equal((await activity.json()).item.revision, 1);
  assert.equal((await request("/api/activity/recall-attempts")).status, 401);

  const crossSiteLogout = await request("/auth/logout", { method: "POST", headers: { Cookie: session, Origin: "https://elsewhere.example" } });
  assert.equal(crossSiteLogout.status, 403);
  const logout = await request("/auth/logout", { method: "POST", headers: { Cookie: session, Origin: base } });
  assert.equal(logout.status, 200);
  assert.equal((await (await request("/api/profile", { headers: { Cookie: session } })).json()).viewer, null);

  const foreignGoogleSessions = [
    { email: "someone@gmail.com", hd: undefined },
    { email: "someone@goa.bits-pilani.ac.in.elsewhere.example" },
    { email: student, hd: undefined },
    { email: student, hd: "elsewhere.example" },
    { email: student, email_verified: false },
  ];
  for (const claims of foreignGoogleSessions) {
    assert.equal(authStatus(await callback(await begin("/#records", claims))), "campus-only");
  }
  for (const claims of [
    { iss: "https://elsewhere.example" }, { aud: "foreign-client" }, { azp: "foreign-client" },
    { nonce: "other" }, { exp: 1 },
  ]) {
    assert.equal(authStatus(await callback(await begin("/", claims))), "failed");
  }
  assert.equal(authStatus(await callback(await begin("/", {}, true))), "failed");

  const redirect = await callback(await begin("/safe/..//elsewhere.example"));
  assert.equal(redirect.headers.get("Location"), "/");
  const productionUnavailable = await createVercelHandler({}, () => db)(makeRequest("/api/profile"));
  assert.equal((await productionUnavailable.json()).auth.configured, false);
});
