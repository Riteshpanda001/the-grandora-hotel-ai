// @vitest-environment node
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createGatewayApp, type GatewayOptions } from '../../server.ts';

interface CapturedRequest {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: string;
}

interface UpstreamHarness {
  baseUrl: string;
  requests: CapturedRequest[];
  abortedCount: number;
  close: () => Promise<void>;
}

async function startMockUpstream(
  handler: (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    body: string,
    state: { markAborted: () => void }
  ) => void | Promise<void>
): Promise<UpstreamHarness> {
  const requests: CapturedRequest[] = [];
  let abortedCount = 0;

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('close', () => {
      if (!res.writableEnded) {
        abortedCount += 1;
      }
    });
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', async () => {
      const body = Buffer.concat(chunks).toString('utf8');
      requests.push({
        method: req.method || 'GET',
        url: req.url || '/',
        headers: req.headers,
        body,
      });
      await handler(req, res, body, {
        markAborted: () => {
          abortedCount += 1;
        },
      });
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    requests,
    get abortedCount() {
      return abortedCount;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

async function startGateway(options: GatewayOptions) {
  const app = createGatewayApp(options);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

describe('Express API Gateway integration', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('proxies GET /api/feedback/summary and preserves GET /api/feedback query params', async () => {
    const upstream = await startMockUpstream((req, res) => {
      if (req.url === '/api/feedback/summary') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ total_feedback: 4, average_rating: 4.75 }));
        return;
      }
      if (req.url?.startsWith('/api/feedback')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([{ id: 'fb_1', query_received: req.url }]));
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(upstream.close);

    const gw = await startGateway({
      fastapiUrl: upstream.baseUrl,
      internalApiKey: 'srv-secret-internal-key',
      enableFrontend: false,
    });
    cleanups.push(gw.close);

    const summaryRes = await fetch(`${gw.baseUrl}/api/feedback/summary`, {
      headers: { Authorization: 'Bearer admin-jwt-1' },
    });
    expect(summaryRes.status).toBe(200);
    expect(await summaryRes.json()).toEqual({ total_feedback: 4, average_rating: 4.75 });

    const listRes = await fetch(`${gw.baseUrl}/api/feedback?limit=25`, {
      headers: { Authorization: 'Bearer admin-jwt-1' },
    });
    expect(listRes.status).toBe(200);
    expect(await listRes.json()).toEqual([{ id: 'fb_1', query_received: '/api/feedback?limit=25' }]);
    expect(upstream.requests[0].headers['authorization']).toBe('Bearer admin-jwt-1');
    expect(upstream.requests[0].headers['x-api-key']).toBe('srv-secret-internal-key');
  });

  it('proxies GET /api/inquiries/analytics and GET /api/feedback/summary with date range query params', async () => {
    const upstream = await startMockUpstream((req, res) => {
      if (req.url?.startsWith('/api/inquiries/analytics')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ totalInquiries: 5, query_received: req.url }));
        return;
      }
      if (req.url?.startsWith('/api/feedback/summary')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ total: 4, query_received: req.url }));
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(upstream.close);

    const gw = await startGateway({
      fastapiUrl: upstream.baseUrl,
      internalApiKey: 'srv-secret-internal-key',
      enableFrontend: false,
    });
    cleanups.push(gw.close);

    const analyticsRes = await fetch(
      `${gw.baseUrl}/api/inquiries/analytics?dateFrom=2026-12-01&dateTo=2026-12-10`,
      { headers: { Authorization: 'Bearer admin-jwt-1' } }
    );
    expect(analyticsRes.status).toBe(200);
    expect(await analyticsRes.json()).toEqual({
      totalInquiries: 5,
      query_received: '/api/inquiries/analytics?dateFrom=2026-12-01&dateTo=2026-12-10',
    });

    const summaryRes = await fetch(
      `${gw.baseUrl}/api/feedback/summary?dateFrom=2026-12-01`,
      { headers: { Authorization: 'Bearer admin-jwt-1' } }
    );
    expect(summaryRes.status).toBe(200);
    expect(await summaryRes.json()).toEqual({
      total: 4,
      query_received: '/api/feedback/summary?dateFrom=2026-12-01',
    });
  });

  it('proxies POST /api/health/knowledge/reindex and test-retrieval with Authorization and internal X-API-Key', async () => {
    const upstream = await startMockUpstream((req, res, body) => {
      if (req.url === '/api/health/knowledge/reindex' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ingest: { status: 'success', total_chunks_created: 45 } }));
        return;
      }
      if (req.url === '/api/health/knowledge/test-retrieval' && req.method === 'POST') {
        const parsed = JSON.parse(body || '{}') as { query?: string };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ query: parsed.query, results_count: 1, results: [] }));
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(upstream.close);

    const gw = await startGateway({
      fastapiUrl: upstream.baseUrl,
      internalApiKey: 'srv-secret-internal-key',
      enableFrontend: false,
    });
    cleanups.push(gw.close);

    const reindexRes = await fetch(`${gw.baseUrl}/api/health/knowledge/reindex`, {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-jwt-kb' },
    });
    expect(reindexRes.status).toBe(200);
    expect((await reindexRes.json()).ingest.status).toBe('success');

    const testRes = await fetch(`${gw.baseUrl}/api/health/knowledge/test-retrieval`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-jwt-kb',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: 'deluxe room amenities', top_k: 4 }),
    });
    expect(testRes.status).toBe(200);
    expect((await testRes.json()).query).toBe('deluxe room amenities');
    expect(upstream.requests[0].headers['authorization']).toBe('Bearer admin-jwt-kb');
    expect(upstream.requests[0].headers['x-api-key']).toBe('srv-secret-internal-key');
  });

  it('proxies GET /api/audit/logs and CSV export with query params and blocks mutating audit methods', async () => {
    const upstream = await startMockUpstream((req, res) => {
      if (req.url?.startsWith('/api/audit/logs/export')) {
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="grandora-audit-logs.csv"',
        });
        res.end('id,eventType\n1,KB_REINDEXED\n');
        return;
      }
      if (req.url?.startsWith('/api/audit/logs')) {
        res.writeHead(200, { 'Content-Type': 'application/json', 'X-Total-Count': '1' });
        res.end(JSON.stringify({ items: [{ id: 1, eventType: 'KB_REINDEXED' }], total: 1 }));
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(upstream.close);

    const gw = await startGateway({
      fastapiUrl: upstream.baseUrl,
      internalApiKey: 'srv-secret-internal-key',
      enableFrontend: false,
    });
    cleanups.push(gw.close);

    const listRes = await fetch(`${gw.baseUrl}/api/audit/logs?limit=20&actionType=KB_REINDEXED`, {
      headers: { Authorization: 'Bearer admin-jwt-audit' },
    });
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('x-total-count')).toBe('1');

    const csvRes = await fetch(`${gw.baseUrl}/api/audit/logs/export?actionType=KB_REINDEXED`, {
      headers: { Authorization: 'Bearer admin-jwt-audit' },
    });
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    expect(await csvRes.text()).toContain('KB_REINDEXED');

    const delRes = await fetch(`${gw.baseUrl}/api/audit/logs`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer admin-jwt-audit' },
    });
    expect(delRes.status).toBe(405);
  });

  it('returns JSON 404/405 for unknown API routes and preserves valid React SPA routing', async () => {
    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'grandora-spa-'));
    fs.writeFileSync(path.join(tmpDist, 'index.html'), '<!doctype html><html><body>SPA</body></html>');
    cleanups.push(() => fs.rmSync(tmpDist, { recursive: true, force: true }));

    const gw = await startGateway({
      fastapiUrl: 'http://127.0.0.1:59999',
      isProduction: true,
      distDir: tmpDist,
      enableFrontend: true,
    });
    cleanups.push(gw.close);

    // Unknown /api/* returns JSON 404 (never SPA index.html)
    const unknownApi = await fetch(`${gw.baseUrl}/api/nonexistent/route`);
    expect(unknownApi.status).toBe(404);
    expect(unknownApi.headers.get('content-type')).toContain('application/json');
    expect(await unknownApi.json()).toEqual({ error: 'API endpoint not found.' });

    // Unsupported HTTP method on valid /api/* returns JSON 405 with Allow header
    const badMethod = await fetch(`${gw.baseUrl}/api/hotel-info`, { method: 'POST' });
    expect(badMethod.status).toBe(405);
    expect(badMethod.headers.get('allow')).toBe('GET');
    expect(badMethod.headers.get('content-type')).toContain('application/json');

    // Valid React SPA routes still serve index.html
    const spaRoute = await fetch(`${gw.baseUrl}/guest/dashboard`);
    expect(spaRoute.status).toBe(200);
    expect(spaRoute.headers.get('content-type')).toContain('text/html');
    expect(await spaRoute.text()).toContain('SPA');
  });

  it('injects server INTERNAL_API_KEY only and discards browser-supplied X-API-Key', async () => {
    const upstream = await startMockUpstream((req, res) => {
      if (req.headers['x-api-key'] !== 'trusted-server-gateway-key') {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: 'Invalid API Key' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([]));
    });
    cleanups.push(upstream.close);

    // 1. With configured server key, spoofed browser X-API-Key is ignored and server key is injected
    const gwWithKey = await startGateway({
      fastapiUrl: upstream.baseUrl,
      internalApiKey: 'trusted-server-gateway-key',
      enableFrontend: false,
    });
    cleanups.push(gwWithKey.close);

    const okRes = await fetch(`${gwWithKey.baseUrl}/api/inquiries/my`, {
      headers: {
        Authorization: 'Bearer guest-token',
        'X-API-Key': 'browser-spoofed-key',
      },
    });
    expect(okRes.status).toBe(200);
    expect(upstream.requests[0].headers['x-api-key']).toBe('trusted-server-gateway-key');

    // 2. Without configured server key, browser-supplied X-API-Key is stripped and upstream rejects 403
    const gwNoKey = await startGateway({
      fastapiUrl: upstream.baseUrl,
      internalApiKey: '',
      enableFrontend: false,
    });
    cleanups.push(gwNoKey.close);

    const rejectedRes = await fetch(`${gwNoKey.baseUrl}/api/inquiries/my`, {
      headers: {
        Authorization: 'Bearer guest-token',
        'X-API-Key': 'trusted-server-gateway-key',
      },
    });
    expect(rejectedRes.status).toBe(403);
    expect(upstream.requests[1].headers['x-api-key']).toBeUndefined();
  });

  it('forwards Cookie and multi-value Set-Cookie attributes and enforces CSRF origin checks', async () => {
    const upstream = await startMockUpstream((req, res) => {
      if (req.url === '/api/chat' && req.method === 'POST') {
        const cookieHdr = String(req.headers.cookie || '');
        if (cookieHdr.includes('grandora_chat_secret=wrong')) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ detail: 'Unauthorized chat session access' }));
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Set-Cookie': [
            'grandora_chat_secret=anon_tok_123; HttpOnly; SameSite=Lax; Secure; Path=/api; Max-Age=7200',
            'grandora_prefs=en; SameSite=Lax; Path=/api',
          ],
          'X-RateLimit-Limit': '20',
          'X-RateLimit-Remaining': '19',
        });
        res.end(
          JSON.stringify({
            session_id: 'grandora_sess_cookie_1',
            message: 'Welcome to The Grandora Hotel.',
            sources: [],
            response_time_ms: 4.2,
            model_used: 'mock',
          })
        );
        return;
      }

      if (req.url === '/api/chat/history/grandora_sess_cookie_1' && req.method === 'GET') {
        const cookieHdr = String(req.headers.cookie || '');
        if (!cookieHdr.includes('grandora_chat_secret=anon_tok_123')) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ detail: 'Session cookie required' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([{ role: 'user', content: 'Check-in time?' }]));
        return;
      }

      if (req.url === '/api/chat/history/grandora_sess_cookie_1' && req.method === 'DELETE') {
        res.writeHead(204, {
          'Set-Cookie': 'grandora_chat_secret=; HttpOnly; SameSite=Lax; Path=/api; Max-Age=0',
        });
        res.end();
        return;
      }

      res.writeHead(404).end();
    });
    cleanups.push(upstream.close);

    const gw = await startGateway({
      fastapiUrl: upstream.baseUrl,
      enableFrontend: false,
    });
    cleanups.push(gw.close);

    // 1. POST /api/chat preserves multiple Set-Cookie headers and attributes
    const chatRes = await fetch(`${gw.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Check-in time?' }),
    });
    expect(chatRes.status).toBe(200);
    expect(chatRes.headers.get('x-ratelimit-limit')).toBe('20');
    expect(chatRes.headers.get('x-ratelimit-remaining')).toBe('19');
    const setCookies = chatRes.headers.getSetCookie();
    expect(setCookies.length).toBe(2);
    expect(setCookies[0]).toContain('grandora_chat_secret=anon_tok_123');
    expect(setCookies[0]).toContain('HttpOnly');
    expect(setCookies[0]).toContain('SameSite=Lax');
    expect(setCookies[0]).toContain('Secure');
    expect(setCookies[0]).toContain('Path=/api');
    expect(setCookies[0]).toContain('Max-Age=7200');

    // 2. Ownership: without cookie -> 403; with cookie -> 200
    const noCookieHist = await fetch(`${gw.baseUrl}/api/chat/history/grandora_sess_cookie_1`);
    expect(noCookieHist.status).toBe(403);

    const withCookieHist = await fetch(`${gw.baseUrl}/api/chat/history/grandora_sess_cookie_1`, {
      headers: { Cookie: 'grandora_chat_secret=anon_tok_123' },
    });
    expect(withCookieHist.status).toBe(200);

    // 3. Cross-site cookie-authorized state change rejected (403)
    const csrfBlocked = await fetch(`${gw.baseUrl}/api/chat/history/grandora_sess_cookie_1`, {
      method: 'DELETE',
      headers: {
        Cookie: 'grandora_chat_secret=anon_tok_123',
        Origin: 'https://evil-attacker.example',
      },
    });
    expect(csrfBlocked.status).toBe(403);

    // 4. Legitimate DELETE preserves 204 and clearing Set-Cookie header
    const delOk = await fetch(`${gw.baseUrl}/api/chat/history/grandora_sess_cookie_1`, {
      method: 'DELETE',
      headers: { Cookie: 'grandora_chat_secret=anon_tok_123' },
    });
    expect(delOk.status).toBe(204);
    expect(delOk.headers.getSetCookie()[0]).toContain('Max-Age=0');
  });

  it('prevents X-Forwarded-For spoofing when trustProxy=false and resolves proxy chain when trustProxy=1', async () => {
    const upstream = await startMockUpstream((_req, res) => {
      res.writeHead(429, {
        'Content-Type': 'application/json',
        'X-RateLimit-Limit': '10',
        'X-RateLimit-Remaining': '0',
        'Retry-After': '42',
      });
      res.end(JSON.stringify({ detail: 'Too many requests' }));
    });
    cleanups.push(upstream.close);

    // trustProxy = false ignores client X-Forwarded-For spoofing
    const gwUntrusted = await startGateway({
      fastapiUrl: upstream.baseUrl,
      trustProxy: false,
      enableFrontend: false,
    });
    cleanups.push(gwUntrusted.close);

    const res1 = await fetch(`${gwUntrusted.baseUrl}/api/inquiries`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '8.8.8.8',
      },
      body: JSON.stringify({ fullName: 'Aarav Mehta', email: 'aarav@example.com' }),
    });
    expect(res1.status).toBe(429);
    expect(res1.headers.get('retry-after')).toBe('42');
    expect(res1.headers.get('x-ratelimit-limit')).toBe('10');
    expect(res1.headers.get('x-ratelimit-remaining')).toBe('0');
    expect(upstream.requests[0].headers['x-forwarded-for']).toBe('127.0.0.1');

    // trustProxy = 1 extracts Express-resolved peer hop
    const gwTrusted = await startGateway({
      fastapiUrl: upstream.baseUrl,
      trustProxy: 1,
      enableFrontend: false,
    });
    cleanups.push(gwTrusted.close);

    await fetch(`${gwTrusted.baseUrl}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.50',
      },
      body: JSON.stringify({ message: 'Pool timings?' }),
    });
    expect(upstream.requests[1].headers['x-forwarded-for']).toBe('203.0.113.50');
  });

  it('streams SSE events cleanly and aborts upstream when client disconnects', async () => {
    let upstreamCancelledResolve: (() => void) | null = null;
    const upstreamCancelled = new Promise<void>((resolve) => {
      upstreamCancelledResolve = resolve;
    });

    const upstream = await startMockUpstream(async (req, res, body) => {
      const parsed = JSON.parse(body || '{}') as { message?: string };
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Set-Cookie': 'grandora_chat_secret=sse_cookie_99; HttpOnly; SameSite=Lax; Path=/api',
        'X-RateLimit-Limit': '20',
        'X-RateLimit-Remaining': '18',
      });

      if (parsed.message === 'slow-cancel-test') {
        res.write('data: {"type":"meta","session_id":"sse_cancel_1"}\n\n');
        const timer = setTimeout(() => {
          if (!res.writableEnded) {
            res.write('data: {"type":"done"}\n\n');
            res.end();
          }
        }, 5000);
        req.on('close', () => {
          clearTimeout(timer);
          upstreamCancelledResolve?.();
        });
        return;
      }

      res.write('data: {"type":"meta","session_id":"sse_ok_1"}\n\n');
      res.write('data: {"type":"token","text":"Check-in begins at 2:00 PM."}\n\n');
      res.write('data: {"type":"done"}\n\n');
      res.write('data: [DONE]\n\n');
      res.end();
    });
    cleanups.push(upstream.close);

    const gw = await startGateway({
      fastapiUrl: upstream.baseUrl,
      enableFrontend: false,
    });
    cleanups.push(gw.close);

    // 1. Successful SSE stream preserves headers + Set-Cookie + frames
    const streamRes = await fetch(`${gw.baseUrl}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'What is check-in time?' }),
    });
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get('content-type')).toContain('text/event-stream');
    expect(streamRes.headers.get('x-ratelimit-limit')).toBe('20');
    expect(streamRes.headers.getSetCookie()[0]).toContain('grandora_chat_secret=sse_cookie_99');
    const text = await streamRes.text();
    expect(text).toContain('Check-in begins at 2:00 PM.');
    expect(text).toContain('data: [DONE]');

    // 2. Client disconnect cancels upstream stream promptly
    const ac = new AbortController();
    const cancelRes = await fetch(`${gw.baseUrl}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ac.signal,
      body: JSON.stringify({ message: 'slow-cancel-test' }),
    });
    const reader = cancelRes.body!.getReader();
    await reader.read(); // Read first chunk
    ac.abort();
    await reader.cancel().catch(() => undefined);

    await Promise.race([
      upstreamCancelled,
      new Promise((_, reject) => setTimeout(() => reject(new Error('Upstream was not aborted on client disconnect')), 2000)),
    ]);
  });

  it('returns 502 on backend connection failure and 504 on upstream timeout', async () => {
    // 1. Closed port -> 502 Bad Gateway
    const closedPort = 59997;
    const gwDown = await startGateway({
      fastapiUrl: `http://127.0.0.1:${closedPort}`,
      enableFrontend: false,
    });
    cleanups.push(gwDown.close);

    const downRes = await fetch(`${gwDown.baseUrl}/api/inquiries/my`, {
      headers: { Authorization: 'Bearer tok' },
    });
    expect(downRes.status).toBe(502);
    const downBody = await downRes.json();
    expect(JSON.stringify(downBody)).not.toContain('59997');
    expect(JSON.stringify(downBody)).not.toContain('ECONNREFUSED');

    // 2. Slow upstream -> 504 Gateway Timeout
    const slowUpstream = await startMockUpstream((_req, res) => {
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200).end('{}');
        }
      }, 600);
    });
    cleanups.push(slowUpstream.close);

    const gwTimeout = await startGateway({
      fastapiUrl: slowUpstream.baseUrl,
      requestTimeoutMs: 120,
      enableFrontend: false,
    });
    cleanups.push(gwTimeout.close);

    const timeoutRes = await fetch(`${gwTimeout.baseUrl}/api/chat/sessions`, {
      headers: { Authorization: 'Bearer tok' },
    });
    expect(timeoutRes.status).toBe(504);
  });

  it('proxies POST /api/inquiries/claim and all admin endpoints with RBAC & X-Total-Count', async () => {
    const upstream = await startMockUpstream((req, res, body) => {
      const auth = req.headers.authorization || '';
      if (req.url === '/api/inquiries/claim' && req.method === 'POST') {
        expect(JSON.parse(body)).toEqual({ referenceId: 'GRD-123456', claimToken: 'tok-xyz' });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ claimed: true, referenceId: 'GRD-123456' }));
        return;
      }

      if (auth !== 'Bearer admin-jwt') {
        res.writeHead(auth ? 403 : 401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: 'Insufficient privileges' }));
        return;
      }

      if (req.url?.startsWith('/api/inquiries?')) {
        res.writeHead(200, { 'Content-Type': 'application/json', 'X-Total-Count': '42' });
        res.end(JSON.stringify([{ referenceId: 'GRD-123456' }]));
        return;
      }
      if (req.url === '/api/inquiries/stats') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ total: 42, pending: 5 }));
        return;
      }
      if (req.url === '/api/inquiries/GRD-123456' && req.method === 'PATCH') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ referenceId: 'GRD-123456', status: 'Confirmed' }));
        return;
      }
      if (req.url === '/api/inquiries/GRD-123456' && req.method === 'DELETE') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'deleted' }));
        return;
      }
      if (req.url === '/api/health/knowledge') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ total_chunks: 45 }));
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(upstream.close);

    const gw = await startGateway({
      fastapiUrl: upstream.baseUrl,
      internalApiKey: 'admin-gw-key',
      enableFrontend: false,
    });
    cleanups.push(gw.close);

    const claimRes = await fetch(`${gw.baseUrl}/api/inquiries/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer guest-jwt' },
      body: JSON.stringify({ referenceId: 'GRD-123456', claimToken: 'tok-xyz' }),
    });
    expect(claimRes.status).toBe(200);
    expect(await claimRes.json()).toEqual({ claimed: true, referenceId: 'GRD-123456' });

    // Guest denied on protected admin endpoints
    expect((await fetch(`${gw.baseUrl}/api/health/knowledge`, { headers: { Authorization: 'Bearer guest-jwt' } })).status).toBe(403);
    expect((await fetch(`${gw.baseUrl}/api/inquiries/stats`)).status).toBe(401);

    // Admin allowed across list (with X-Total-Count), stats, PATCH, DELETE, knowledge
    const listRes = await fetch(`${gw.baseUrl}/api/inquiries?status=Pending`, {
      headers: { Authorization: 'Bearer admin-jwt' },
    });
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('x-total-count')).toBe('42');

    const patchRes = await fetch(`${gw.baseUrl}/api/inquiries/GRD-123456`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-jwt' },
      body: JSON.stringify({ status: 'Confirmed' }),
    });
    expect(patchRes.status).toBe(200);

    const delRes = await fetch(`${gw.baseUrl}/api/inquiries/GRD-123456`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer admin-jwt' },
    });
    expect(delRes.status).toBe(200);

    const diagRes = await fetch(`${gw.baseUrl}/api/health/knowledge`, {
      headers: { Authorization: 'Bearer admin-jwt' },
    });
    expect(diagRes.status).toBe(200);
  });

  it('resolves Render BACKEND_HOSTPORT scheme automatically without throwing', async () => {
    const upstream = await startMockUpstream((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ready: true }));
    });
    cleanups.push(upstream.close);

    const parsed = new URL(upstream.baseUrl);
    const prevFastapi = process.env.FASTAPI_URL;
    const prevBackend = process.env.BACKEND_URL;
    const prevHostport = process.env.BACKEND_HOSTPORT;
    delete process.env.FASTAPI_URL;
    delete process.env.BACKEND_URL;
    process.env.BACKEND_HOSTPORT = parsed.host;
    try {
      const gw = await startGateway({ enableFrontend: false });
      cleanups.push(gw.close);
      const res = await fetch(`${gw.baseUrl}/api/ready`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ready: true });
    } finally {
      if (prevFastapi === undefined) delete process.env.FASTAPI_URL;
      else process.env.FASTAPI_URL = prevFastapi;
      if (prevBackend === undefined) delete process.env.BACKEND_URL;
      else process.env.BACKEND_URL = prevBackend;
      if (prevHostport === undefined) delete process.env.BACKEND_HOSTPORT;
      else process.env.BACKEND_HOSTPORT = prevHostport;
    }
  });
});
