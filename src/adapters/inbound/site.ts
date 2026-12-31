import { readFileSync } from 'node:fs';
import type { RequestListener } from 'node:http';
import { join } from 'node:path';

import type { Messages } from '../../ports/inbound/messages.ts';
import { route, send } from './http.ts';

const assets = new Map([
  ['/', 'text/html'], ['/style.css', 'text/css'], ['/app.js', 'text/javascript'], ['/mark.svg', 'image/svg+xml'],
]);

const policy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; "
 + "frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";

export function site(api: Messages, root: string): RequestListener {
  const limits = new Map<string, number>();
  let reset = Date.now() + 60000;

  return (req, res) => {
    res.setHeader('Content-Security-Policy', policy);
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    const path = req.url ?? '';

    if (path.startsWith('/api/')) {
      if (req.headers.origin && req.headers.origin !== 'https://' + req.headers.host) {
        return send(res, 403);
      }
      if (req.headers['sec-fetch-site'] === 'cross-site') {
        return send(res, 403);
      }
      if (Date.now() >= reset) {
        reset = Date.now() + 60000;
        limits.clear();
      }

      const address = req.socket.remoteAddress ?? '';
      const count = limits.get(address) ?? 0;

      if (count >= 120 || (!count && limits.size >= 4096)) {
        return send(res, 429);
      }
      limits.set(address, count + 1);

      if (Number(req.headers['content-length']) > 266240) {
        return send(res, 413);
      }
      void route(api, req, res);

      return;
    }

    const mime = assets.get(path);

    if (!mime || !['GET', 'HEAD'].includes(req.method ?? '')) {
      return send(res, 404);
    }

    try {
      const contents = readFileSync(join(root, path === '/' ? 'index.html' : path.slice(1)));

      res.setHeader('Content-Type', mime + '; charset=utf-8');
      res.end(contents);
    } catch {
      send(res, 503);
    }
  };
}
