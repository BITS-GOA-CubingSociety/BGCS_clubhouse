export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const mimeTypes = {
  ".avif": "image/avif",
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export function contentType(path) {
  return mimeTypes[path.slice(path.lastIndexOf(".")).toLowerCase()] ?? "application/octet-stream";
}

export function assetPath(url) {
  try {
    const path = decodeURIComponent(new URL(url).pathname);
    if (path.includes("\\") || path.includes("\0") || path.split("/").some((part) => part[0] === ".")) return null;
    if (path === "/" || /^\/[a-z][a-z0-9-]*\/?$/u.test(path)) return "/index.html";
    return path;
  } catch {
    return null;
  }
}

export function assetResponse(request, path, bytes, development = false) {
  return new Response(request.method === "HEAD" ? null : bytes, {
    headers: {
      "Content-Type": contentType(path),
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": development || path.endsWith(".html") ? "no-cache" : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function privateId(namespace, value) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const encoded = [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${namespace}:${encoded}`;
}
