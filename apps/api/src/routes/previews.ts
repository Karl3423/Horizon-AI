import { ForbiddenError, NotFoundError, UnauthorizedError } from '@horizon/shared-utils';
import type { TaskId } from '@horizon/shared-utils';
import { type NextFunction, type Request, type Response, Router } from 'express';
import type { Container } from '../container.js';

const COOKIE_NAME = 'horizon_preview_session';
const COOKIE_MAX_AGE_MS = 30 * 60 * 1000;

/**
 * Live-preview proxy: streams a long-lived sandbox HTTP server through
 * the API so the frontend can iframe it without exposing internal
 * sandbox IPs to the browser.
 *
 * URL shape: `GET /api/v1/previews/:previewId/*` (the wildcard path is
 * forwarded verbatim to the sandbox port).
 *
 * Auth: JWT required, either via Authorization header (API clients) or
 * `?token=<jwt>` query param (iframe initial load). On successful auth
 * we set a preview-scoped cookie so subsequent relative-path requests
 * from the iframe (css/js/img loads) are accepted without re-auth.
 *
 * Cross-user safety: the preview record carries the issuing userId and
 * we reject if the authenticated user does not match.
 */
export function previewsRoutes(c: Container): Router {
  const r = Router();

  const handler = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const previewId = req.params.previewId as string | undefined;
      if (!previewId) throw new NotFoundError('Preview', 'unknown');

      // 1) Authenticate. Order: Authorization header > ?token= > preview cookie.
      let actorUserId: string | undefined = req.actor?.userId;
      let tokenFromQuery: string | undefined;
      if (!actorUserId) {
        const q = (req.query as Record<string, unknown>).token;
        if (typeof q === 'string' && q.length > 0) {
          tokenFromQuery = q;
          try {
            const claims = await c.tokens.verifyAccess(q);
            actorUserId = claims.sub;
          } catch {
            /* fall through to cookie */
          }
        }
      }
      if (!actorUserId) {
        const cookieToken = (req.cookies as Record<string, unknown> | undefined)?.[COOKIE_NAME];
        if (typeof cookieToken === 'string' && cookieToken.length > 0) {
          try {
            const claims = await c.tokens.verifyAccess(cookieToken);
            actorUserId = claims.sub;
          } catch {
            /* invalid cookie */
          }
        }
      }
      if (!actorUserId) {
        throw new UnauthorizedError('Authentication required for preview');
      }

      // 2) Look up the preview.
      const preview = await c.livePreviews.get(previewId);
      if (!preview) {
        throw new NotFoundError('Preview', previewId);
      }
      if (preview.userId !== actorUserId) {
        throw new ForbiddenError('Preview belongs to a different user');
      }

      // Optional defense-in-depth: confirm the task is still alive (i.e.
      // the previous task wasn't deleted under us).
      try {
        await c.tasksPort.findById(preview.taskId as TaskId);
      } catch {
        // ignore — preview can still serve even if the task lookup fails
      }

      // 3) If we authenticated via query token, set a preview-scoped cookie
      //    so sub-resource fetches from the iframe don't need to repeat ?token=.
      if (tokenFromQuery) {
        res.cookie(COOKIE_NAME, tokenFromQuery, {
          httpOnly: true,
          sameSite: 'lax',
          maxAge: COOKIE_MAX_AGE_MS,
          path: `/api/v1/previews/${previewId}`,
        });
      }

      // 4) Build the upstream URL.
      const subPath = extractSubPath(req.originalUrl, previewId);
      const upstream = new URL(`http://${preview.host}:${preview.port}${subPath}`);

      // 5) Proxy the request via fetch.
      const upstreamRes = await proxyFetch(upstream, req);

      // 6) Touch the preview so it doesn't get reaped while in use.
      await c.livePreviews.touch(previewId).catch(() => {});

      // 7) Stream the response back. Strip hop-by-hop headers.
      res.status(upstreamRes.status);
      upstreamRes.headers.forEach((value, key) => {
        if (HOP_BY_HOP.has(key.toLowerCase())) return;
        if (key.toLowerCase() === 'content-length') {
          // We pipe a stream — let express set content-length itself.
          return;
        }
        res.setHeader(key, value);
      });
      if (!upstreamRes.body) {
        res.end();
        return;
      }
      const reader = upstreamRes.body.getReader();
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) res.write(Buffer.from(value));
      }
      res.end();
    } catch (err) {
      // Connection refused = sandbox died or HTTP server crashed. Surface
      // a friendly 502 so the iframe shows a "preview unavailable" page
      // instead of a network error.
      const message = err instanceof Error ? err.message : String(err);
      if (/ECONNREFUSED|fetch failed/i.test(message)) {
        res
          .status(502)
          .type('text/plain')
          .send('Preview server is no longer reachable. The session may have expired.');
        return;
      }
      next(err);
    }
  };

  r.get('/:previewId{/*splat}', handler);
  r.head('/:previewId{/*splat}', handler);
  return r;
}

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function extractSubPath(originalUrl: string, previewId: string): string {
  // originalUrl looks like `/api/v1/previews/<id>/foo/bar?x=1`. Strip the
  // mount prefix to get `/foo/bar?x=1`. If the path is exactly the preview
  // root, default to `/` so the upstream serves its index.
  const marker = `/previews/${previewId}`;
  const idx = originalUrl.indexOf(marker);
  let rest = idx >= 0 ? originalUrl.slice(idx + marker.length) : originalUrl;
  if (rest.length === 0) rest = '/';
  if (!rest.startsWith('/') && !rest.startsWith('?')) rest = `/${rest}`;
  // Drop the `?token=` query param before forwarding so the upstream
  // doesn't see our JWT.
  rest = stripToken(rest);
  if (rest.length === 0) rest = '/';
  return rest;
}

function stripToken(pathAndQuery: string): string {
  const qIdx = pathAndQuery.indexOf('?');
  if (qIdx < 0) return pathAndQuery;
  const path = pathAndQuery.slice(0, qIdx);
  const params = new URLSearchParams(pathAndQuery.slice(qIdx + 1));
  params.delete('token');
  const remaining = params.toString();
  return remaining.length > 0 ? `${path}?${remaining}` : path;
}

async function proxyFetch(upstream: URL, req: Request): Promise<globalThis.Response> {
  const init: RequestInit = {
    method: req.method,
    redirect: 'manual',
  };
  // Forward a minimal, safe subset of headers. NEVER forward
  // Authorization or our preview cookie — the upstream is untrusted.
  const headers = new Headers();
  for (const k of ['accept', 'accept-language', 'user-agent', 'range']) {
    const v = req.headers[k];
    if (typeof v === 'string') headers.set(k, v);
  }
  init.headers = headers;
  return await fetch(upstream.toString(), init);
}
