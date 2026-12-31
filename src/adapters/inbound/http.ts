import type { IncomingMessage, ServerResponse } from 'node:http';

import type { Messages } from '../../ports/inbound/messages.ts';

export function send(res: ServerResponse, status: number, value: unknown = {}): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export async function route(api: Messages, req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (req.method === 'GET' && req.url === '/api/length') {
      return send(res, 200, { length: api.length() });
    }

    const path = req.url ?? '';

    if (req.method !== 'POST' || !['/api/messages', '/api/status', '/api/messages/consume'].includes(path)) {
      return send(res, 404);
    }
    if (req.headers['content-type'] !== 'application/json') {
      return send(res, 415);
    }

    let body = '';

    req.setEncoding('utf8');

    for await (const part of req) {
      body += part;

      if (body.length > 266240) {
        return send(res, 413);
      }
    }
    const input: unknown = JSON.parse(body);

    if (!record(input)) {
      return send(res, 400);
    }

    const { id, iv, payload, length, ttl, version } = input;

    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) {
      return send(res, 400);
    }
    if (path === '/api/messages') {
      if (
        typeof iv !== 'string'
   || typeof payload !== 'string'
   || typeof length !== 'number'
 || typeof ttl !== 'number'
   || version !== 1
   || Object.keys(input).length !== 6
      ) {
        return send(res, 400);
      }

      const status = api.create({ id, iv, payload, length, ttl, version });

      return send(res, status === 'created' ? 200 : status === 'invalid' ? 400 : 409, { status });
    }
    if (Object.keys(input).length !== 1) {
      return send(res, 400);
    }
    send(res, 200, api.inspect(id, path === '/api/messages/consume'));
  } catch(error) {
    send(res, error instanceof SyntaxError ? 400 : 503);
  }
}
