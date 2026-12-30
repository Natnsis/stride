interface Env {
  /** HTTPS address of the API server. Set with: npx wrangler secret put API_ORIGIN */
  API_ORIGIN: string;
}

/** Passes /api on to the server, so the app and the API share one address. Cloudflare serves everything else. */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname, search } = new URL(request.url);
    try {
      return await fetch(new Request(env.API_ORIGIN + pathname + search, request), { redirect: 'manual' });
    } catch {
      return Response.json({ error: 'Stride is not available right now. Try again soon.' }, { status: 502 });
    }
  },
};
