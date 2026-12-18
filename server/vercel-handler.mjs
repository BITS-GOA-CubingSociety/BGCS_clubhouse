import { handleApi } from './api.mjs';
import { googleAuthSettings, googleAuthStatus, googleIdentity, handleGoogleAuth } from './google-auth.mjs';

export function createVercelHandler(env, database) {
  const settings = googleAuthSettings(env);
  return async (request) => {
    const url = new URL(request.url);
    const route = url.pathname === '/api/clubhouse' ? url.searchParams.get('__bgcs_route') : url.pathname;
    if (!route || !/^\/(api|auth)\/[a-z0-9_/-]+$/iu.test(route)) {
      return new Response('Page not found', { status: 404 });
    }
    url.pathname = route;
    url.searchParams.delete('__bgcs_route');
    const routed = url.href === request.url ? request : new Request(url, request);
    try {
      const db = database();
      if (route.startsWith('/auth/')) return await handleGoogleAuth(routed, db, settings);
      return await handleApi(routed, db, await googleIdentity(routed, db, settings), googleAuthStatus(settings));
    } catch {
      return Response.json({ error: 'Clubhouse storage is temporarily unavailable.' }, {
        status: 503, headers: { 'Cache-Control': 'no-store' },
      });
    }
  };
}
