/** Browser-side helper for calling this app's own AI routes, attaching the signed-in user's login when there is one. */
let tokenProvider: (() => Promise<string | null>) | null = null;
export const setTokenProvider = (p: (() => Promise<string | null>) | null) => { tokenProvider = p; };

export async function postAI(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  if (!/^\/api\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(path)) throw new Error('Invalid integration endpoint.');
  const token = tokenProvider ? await tokenProvider().catch(() => null) : null;
  return fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    signal, cache: 'no-store', redirect: 'error', credentials: 'same-origin',
  });
}
