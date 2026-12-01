export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/auth/")) return handleGoogleAuth(request, env.DB, googleAuthSettings(env));
    if (pathname.startsWith("/api/")) {
      const settings = googleAuthSettings(env);
      try {
        return await handleApi(request, env.DB, await googleIdentity(request, env.DB, settings), googleAuthStatus(settings));
      } catch {
        return Response.json({ error: "Club sign-in is temporarily unavailable." }, { status: 503, headers: authHeaders() });
      }
    }
    if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405 });
    const path = assetPath(request.url);
    if (!path || !Object.hasOwn(assets, path)) return new Response("Page not found", { status: 404 });
    const bytes = Uint8Array.from(atob(assets[path]), (character) => character.charCodeAt(0));
    return assetResponse(request, path, bytes);
  },
};
