import { mkdir, readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { handleApi } from "./api.mjs";
import { openDatabase } from "./database.mjs";
import { googleAuthSettings, googleAuthStatus, googleIdentity, handleGoogleAuth } from "./google-auth.mjs";
import { assetPath, assetResponse, privateId } from "./http.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const publicRoot = await realpath(resolve(root, "public"));
const dbPath = process.env.BGCS_DB_PATH ?? resolve(root, ".data", "clubhouse.sqlite");
const port = Number(process.env.PORT ?? 3000);
const hostname = "127.0.0.1";
const cookieName = "bgcs_session";
const cookieLifetime = 60 * 60 * 24 * 365;
const tokenPattern = new RegExp(`(?:^|; )${cookieName}=([a-f0-9]{64})(?:;|$)`, "u");
const googleMode = process.env.BGCS_AUTH_MODE === "google";
const googleSettings = googleAuthSettings(process.env, { allowLoopback: true });

if (dbPath !== ":memory:") await mkdir(dirname(dbPath), { recursive: true });
const db = openDatabase(dbPath);

function demoToken() {
  return crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
}

function demoCookie(response, token) {
  response.headers.set("Set-Cookie", `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${cookieLifetime}`);
  return response;
}

async function serve(request) {
  const { pathname } = new URL(request.url);
  const existingToken = tokenPattern.exec(request.headers.get("cookie") ?? "")?.[1];
  if (pathname.startsWith("/auth/")) {
    return googleMode ? handleGoogleAuth(request, db, googleSettings) : new Response("Page not found", { status: 404 });
  }
  if (pathname.startsWith("/api/")) {
    if (googleMode) {
      return handleApi(request, db, await googleIdentity(request, db, googleSettings), googleAuthStatus(googleSettings));
    }
    const token = existingToken ?? demoToken();
    const identity = { id: await privateId("local", token), canManageEvents: true };
    const response = await handleApi(request, db, identity, { provider: "local", configured: true, domain: null });
    return existingToken ? response : demoCookie(response, token);
  }

  if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405 });
  const path = assetPath(request.url);
  if (path) {
    try {
      const filename = await realpath(resolve(publicRoot, "." + path));
      if (filename.startsWith(publicRoot + sep)) {
        const bytes = await readFile(filename);
        const response = assetResponse(request, path, bytes, true);
        return !googleMode && !existingToken && path === "/index.html" ? demoCookie(response, demoToken()) : response;
      }
    } catch (error) {
      if (!["ENOENT", "ENOTDIR", "EISDIR"].includes(error.code)) throw error;
    }
  }
  return new Response("Page not found", { status: 404 });
}

const server = createServer(async (incoming, outgoing) => {
  try {
    const host = incoming.headers.host ?? `${hostname}:${port}`;
    if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/u.test(host)) {
      outgoing.writeHead(421).end();
      return;
    }
    const method = incoming.method ?? "GET";
    const request = new Request(`http://${host}${incoming.url}`, {
      method,
      headers: incoming.headers,
      ...(["HEAD", "GET"].includes(method) ? {} : { body: Readable.toWeb(incoming), duplex: "half" }),
    });
    const response = await serve(request);
    const headers = Object.fromEntries(response.headers);
    const setCookies = response.headers.getSetCookie();
    if (setCookies.length) headers["set-cookie"] = setCookies;
    outgoing.writeHead(response.status, headers);
    if (response.body) await pipeline(Readable.fromWeb(response.body), outgoing);
    else outgoing.end();
  } catch (error) {
    console.error(error);
    if (!outgoing.headersSent) outgoing.writeHead(500);
    if (!outgoing.destroyed) outgoing.end("The clubhouse server encountered an error.");
  }
});

server.on("error", (error) => {
  db.close();
  console.error(`Unable to start the clubhouse server: ${error.message}`);
  process.exitCode = 1;
});

server.listen(port, hostname, () => {
  const address = server.address();
  console.log(`BGCS Clubhouse is available at http://${hostname}:${address.port}`);
});
