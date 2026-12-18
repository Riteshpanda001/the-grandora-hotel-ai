import 'dotenv/config';
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOTEL_KNOWLEDGE_BASE } from './server/knowledgeBase.ts';
import type { InquirySubmission } from './src/types/hotel.ts';

export interface GatewayOptions {
  fastapiUrl?: string;
  internalApiKey?: string;
  trustProxy?: boolean | number | string;
  requestTimeoutMs?: number;
  streamTimeoutMs?: number;
  allowedOrigins?: string[];
  isProduction?: boolean;
  distDir?: string;
  enableFrontend?: boolean;
}

interface ResolvedGatewayConfig {
  fastapiUrl: string;
  internalApiKey: string;
  trustProxy: boolean | number | string;
  requestTimeoutMs: number;
  streamTimeoutMs: number;
  allowedOrigins: string[];
  isProduction: boolean;
  distDir: string;
  enableFrontend: boolean;
}

const API_ROUTE_METHODS: Array<{ pattern: RegExp; methods: string[] }> = [
  { pattern: /^\/api\/health\/?$/, methods: ['GET'] },
  { pattern: /^\/api\/ready\/?$/, methods: ['GET'] },
  { pattern: /^\/api\/health\/knowledge\/?$/, methods: ['GET'] },
  { pattern: /^\/api\/health\/knowledge\/reindex\/?$/, methods: ['POST'] },
  { pattern: /^\/api\/health\/knowledge\/test-retrieval\/?$/, methods: ['POST'] },
  { pattern: /^\/api\/audit\/logs\/?$/, methods: ['GET'] },
  { pattern: /^\/api\/audit\/logs\/export\/?$/, methods: ['GET'] },
  { pattern: /^\/api\/hotel-info\/?$/, methods: ['GET'] },
  { pattern: /^\/api\/chat\/?$/, methods: ['POST'] },
  { pattern: /^\/api\/chat\/stream\/?$/, methods: ['POST'] },
  { pattern: /^\/api\/chat\/sessions\/?$/, methods: ['GET'] },
  { pattern: /^\/api\/chat\/history\/[^/]+\/?$/, methods: ['GET', 'DELETE'] },
  { pattern: /^\/api\/feedback\/?$/, methods: ['GET', 'POST'] },
  { pattern: /^\/api\/feedback\/summary\/?$/, methods: ['GET'] },
  { pattern: /^\/api\/inquiries\/?$/, methods: ['GET', 'POST'] },
  { pattern: /^\/api\/inquiries\/stats\/?$/, methods: ['GET'] },
  { pattern: /^\/api\/inquiries\/analytics\/?$/, methods: ['GET'] },
  { pattern: /^\/api\/inquiries\/my\/?$/, methods: ['GET'] },
  { pattern: /^\/api\/inquiries\/claim\/?$/, methods: ['POST'] },
  { pattern: /^\/api\/inquiries\/[^/]+\/?$/, methods: ['GET', 'PATCH', 'DELETE'] },
];

function resolveUpstreamBaseUrl(rawUrl: string, defaultScheme: 'http' | 'https' = 'http'): string {
  const cleaned = rawUrl.trim().replace(/\/+$/, '');
  if (!cleaned) return 'http://127.0.0.1:8000';
  return /^https?:\/\//i.test(cleaned) ? cleaned : `${defaultScheme}://${cleaned}`;
}

function resolveGatewayConfig(options: GatewayOptions = {}): ResolvedGatewayConfig {
  const defaultTimeout = Number(process.env.REQUEST_TIMEOUT_MS) || 30000;
  const envOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const explicitOrEnvBackend =
    options.fastapiUrl || process.env.FASTAPI_URL || process.env.BACKEND_URL || '';
  const fastapiUrl = explicitOrEnvBackend.trim()
    ? resolveUpstreamBaseUrl(explicitOrEnvBackend, 'http')
    : process.env.BACKEND_HOSTPORT?.trim()
      ? resolveUpstreamBaseUrl(process.env.BACKEND_HOSTPORT, 'http')
      : process.env.BACKEND_HOST?.trim()
        ? resolveUpstreamBaseUrl(process.env.BACKEND_HOST, 'https')
        : 'http://127.0.0.1:8000';

  return {
    fastapiUrl,
    internalApiKey: (
      options.internalApiKey ??
      process.env.INTERNAL_API_KEY ??
      process.env.API_KEY ??
      ''
    ).trim(),
    trustProxy:
      options.trustProxy !== undefined
        ? options.trustProxy
        : process.env.TRUST_PROXY === 'true'
          ? 1
          : false,
    requestTimeoutMs: options.requestTimeoutMs ?? defaultTimeout,
    streamTimeoutMs:
      options.streamTimeoutMs ??
      (Number(process.env.STREAM_TIMEOUT_MS) || Math.max(defaultTimeout, 60000)),
    allowedOrigins: options.allowedOrigins ?? envOrigins,
    isProduction:
      options.isProduction ??
      (process.env.NODE_ENV === 'production' || import.meta.url.endsWith('.js')),
    distDir: options.distDir ?? path.resolve(process.cwd(), 'dist'),
    enableFrontend: options.enableFrontend ?? true,
  };
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function extractSanitizedClientIp(req: Request): string {
  let rawIp = req.ip || req.socket?.remoteAddress || '';
  if (rawIp.startsWith('::ffff:')) {
    rawIp = rawIp.slice(7);
  }
  return rawIp;
}

function appendQueryParams(targetUrl: URL, query: Request['query']): void {
  for (const [key, val] of Object.entries(query)) {
    if (typeof val === 'string') {
      targetUrl.searchParams.set(key, val);
    } else if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string') {
          targetUrl.searchParams.append(key, item);
        }
      }
    }
  }
}

function buildForwardHeaders(
  req: Request,
  config: ResolvedGatewayConfig,
  includeJsonContentType = false,
  forwardCookies = false
): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (req.headers.authorization) {
    headers['Authorization'] = String(req.headers.authorization);
  }
  if (config.internalApiKey) {
    // Inject privileged internal gateway key from server config only; never forward browser x-api-key
    headers['X-API-Key'] = config.internalApiKey;
  }
  const clientIp = extractSanitizedClientIp(req);
  if (clientIp) {
    headers['X-Forwarded-For'] = clientIp;
  }
  if (forwardCookies && req.headers.cookie) {
    headers['Cookie'] = String(req.headers.cookie);
  }
  return headers;
}

function forwardResponseHeaders(
  upstream: globalThis.Response,
  res: Response,
  includeCookies = false
): void {
  const headerNames = [
    ['x-ratelimit-limit', 'X-RateLimit-Limit'],
    ['x-ratelimit-remaining', 'X-RateLimit-Remaining'],
    ['retry-after', 'Retry-After'],
    ['x-total-count', 'X-Total-Count'],
  ] as const;

  for (const [src, dest] of headerNames) {
    const val = upstream.headers.get(src);
    if (val !== null) {
      res.setHeader(dest, val);
    }
  }

  if (includeCookies) {
    const getSetCookieFn = (upstream.headers as unknown as { getSetCookie?: () => string[] })
      .getSetCookie;
    const cookies =
      typeof getSetCookieFn === 'function'
        ? getSetCookieFn.call(upstream.headers)
        : upstream.headers.get('set-cookie')
          ? [upstream.headers.get('set-cookie') as string]
          : [];
    if (cookies.length > 0) {
      res.setHeader('Set-Cookie', cookies);
    }
  }
}

function verifyCookieCsrfOrigin(
  req: Request,
  res: Response,
  config: ResolvedGatewayConfig
): boolean {
  const cookieHeader = String(req.headers.cookie || '');
  if (!cookieHeader.includes('grandora_chat_secret=')) {
    return true;
  }

  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'cross-site') {
    res.status(403).json({ error: 'Cross-site cookie request rejected.' });
    return false;
  }

  const origin = req.headers.origin;
  if (origin !== undefined) {
    const originStr = String(origin).trim();
    if (!originStr || originStr === 'null') {
      res.status(403).json({ error: 'Cross-site cookie request rejected.' });
      return false;
    }
    try {
      const originHost = new URL(originStr).host;
      const reqHost = req.get('host') || '';
      const explicitlyAllowed = config.allowedOrigins.includes(originStr);
      if (!explicitlyAllowed && reqHost && originHost !== reqHost) {
        res.status(403).json({ error: 'Cross-site cookie request rejected.' });
        return false;
      }
    } catch {
      res.status(403).json({ error: 'Cross-site cookie request rejected.' });
      return false;
    }
  }
  return true;
}

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: string; cause?: unknown };
  if (
    e.name === 'TimeoutError' ||
    e.name === 'AbortError' ||
    e.code === 'ETIMEDOUT' ||
    e.code === 'UND_ERR_HEADERS_TIMEOUT' ||
    e.code === 'UND_ERR_BODY_TIMEOUT'
  ) {
    return true;
  }
  return e.cause ? isTimeoutError(e.cause) : false;
}

function handleProxyError(
  error: unknown,
  res: Response,
  routeLabel: string,
  gatewayMessage: string,
  timeoutMessage: string
): void {
  const errName = error instanceof Error ? error.name : 'UnknownError';
  console.error(`Gateway proxy failure on ${routeLabel} [${errName}]`);

  if (res.headersSent) {
    if (!res.writableEnded) res.end();
    return;
  }

  if (isTimeoutError(error)) {
    res.status(504).json({ error: timeoutMessage });
    return;
  }
  res.status(502).json({ error: gatewayMessage });
}

async function parseUpstreamJson(response: globalThis.Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { error: 'Invalid response received from backend service.' };
  }
}

interface ProxyJsonParams {
  method: string;
  upstreamPath: string;
  routeLabel: string;
  gatewayMessage: string;
  timeoutMessage: string;
  body?: unknown;
  includeQuery?: boolean;
  forwardCookies?: boolean;
  includeCookies?: boolean;
  timeoutMs?: number;
}

async function proxyJsonRequest(
  req: Request,
  res: Response,
  config: ResolvedGatewayConfig,
  params: ProxyJsonParams
): Promise<void> {
  if (
    params.forwardCookies &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(params.method.toUpperCase()) &&
    !verifyCookieCsrfOrigin(req, res, config)
  ) {
    return;
  }

  try {
    const targetUrl = new URL(`${config.fastapiUrl}${params.upstreamPath}`);
    if (params.includeQuery) {
      appendQueryParams(targetUrl, req.query);
    }

    const hasBody = params.body !== undefined;
    const fastApiResponse = await fetch(targetUrl.toString(), {
      method: params.method,
      headers: buildForwardHeaders(req, config, hasBody, Boolean(params.forwardCookies)),
      signal: AbortSignal.timeout(params.timeoutMs ?? config.requestTimeoutMs),
      ...(hasBody ? { body: JSON.stringify(params.body) } : {}),
    });

    forwardResponseHeaders(fastApiResponse, res, Boolean(params.includeCookies));

    if (fastApiResponse.status === 204) {
      res.status(204).end();
      return;
    }

    const data = await parseUpstreamJson(fastApiResponse);
    res.status(fastApiResponse.status).json(data);
  } catch (error) {
    handleProxyError(error, res, params.routeLabel, params.gatewayMessage, params.timeoutMessage);
  }
}

export function createGatewayApp(options: GatewayOptions = {}): express.Express {
  const config = resolveGatewayConfig(options);
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (config.isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  // Liveness health check: report proxy status and probe Python FastAPI backend
  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      const response = await fetch(`${config.fastapiUrl}/api/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const backendHealth = (await parseUpstreamJson(response)) as Record<string, unknown>;
        res.json({
          ok: true,
          service: 'The Grandora Hotel Frontend Proxy',
          fastapi_backend: {
            status: 'online',
            ...backendHealth,
          },
        });
        return;
      }
      res.status(503).json({
        ok: false,
        service: 'The Grandora Hotel Frontend Proxy',
        fastapi_backend: {
          status: 'degraded',
          statusCode: response.status,
        },
      });
    } catch {
      res.status(503).json({
        ok: false,
        service: 'The Grandora Hotel Frontend Proxy',
        fastapi_backend: {
          status: 'offline',
          note: 'FastAPI backend is offline or starting up.',
        },
      });
    }
  });

  // Readiness probe proxied to FastAPI /api/ready
  app.get('/api/ready', async (_req: Request, res: Response) => {
    try {
      const response = await fetch(`${config.fastapiUrl}/api/ready`, {
        method: 'GET',
        signal: AbortSignal.timeout(5000),
      });
      const data = await parseUpstreamJson(response);
      res.status(response.status).json(data);
    } catch {
      res.status(503).json({ ready: false, error: 'Backend service unreachable.' });
    }
  });

  // Admin Protected: Knowledge base and vector index diagnostics
  app.get('/api/health/knowledge', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'GET',
      upstreamPath: '/api/health/knowledge',
      routeLabel: 'GET /api/health/knowledge',
      gatewayMessage: 'Knowledge diagnostics service unavailable.',
      timeoutMessage: 'Knowledge diagnostics request timed out.',
      timeoutMs: 8000,
    });
  });

  // Admin Protected: Controlled Knowledge Base rebuild
  app.post('/api/health/knowledge/reindex', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'POST',
      upstreamPath: '/api/health/knowledge/reindex',
      routeLabel: 'POST /api/health/knowledge/reindex',
      gatewayMessage: 'Knowledge rebuild service unavailable.',
      timeoutMessage: 'Knowledge rebuild request timed out.',
      body: {},
      timeoutMs: 30000,
    });
  });

  // Admin Protected: RAG Retrieval Diagnostic test query
  app.post('/api/health/knowledge/test-retrieval', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'POST',
      upstreamPath: '/api/health/knowledge/test-retrieval',
      routeLabel: 'POST /api/health/knowledge/test-retrieval',
      gatewayMessage: 'Retrieval diagnostics service unavailable.',
      timeoutMessage: 'Retrieval diagnostics request timed out.',
      body: req.body ?? {},
      timeoutMs: 10000,
    });
  });

  // Admin Protected: Read-only paginated Audit Logs
  app.get('/api/audit/logs', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'GET',
      upstreamPath: '/api/audit/logs',
      routeLabel: 'GET /api/audit/logs',
      gatewayMessage: 'Audit logs service unavailable.',
      timeoutMessage: 'Audit logs request timed out.',
      includeQuery: true,
    });
  });

  // Admin Protected: Formula-safe Audit Logs CSV Export
  app.get('/api/audit/logs/export', async (req: Request, res: Response) => {
    try {
      const targetUrl = new URL(`${config.fastapiUrl}/api/audit/logs/export`);
      appendQueryParams(targetUrl, req.query);

      const fastApiResponse = await fetch(targetUrl.toString(), {
        method: 'GET',
        headers: buildForwardHeaders(req, config, false, false),
        signal: AbortSignal.timeout(config.requestTimeoutMs),
      });

      forwardResponseHeaders(fastApiResponse, res, false);

      if (!fastApiResponse.ok) {
        const data = await parseUpstreamJson(fastApiResponse);
        res.status(fastApiResponse.status).json(data);
        return;
      }

      const contentDisposition = fastApiResponse.headers.get('content-disposition');
      if (contentDisposition) {
        res.setHeader('Content-Disposition', contentDisposition);
      }
      const csvText = await fastApiResponse.text();
      res.status(200).type('text/csv; charset=utf-8').send(csvText);
    } catch (error) {
      handleProxyError(
        error,
        res,
        'GET /api/audit/logs/export',
        'Audit export service unavailable.',
        'Audit export request timed out.'
      );
    }
  });

  // Hotel Info: Authoritative endpoint from Python FastAPI backend with verified local snapshot fallback
  app.get('/api/hotel-info', async (req: Request, res: Response) => {
    try {
      const response = await fetch(`${config.fastapiUrl}/api/hotel-info`, {
        method: 'GET',
        headers: buildForwardHeaders(req, config),
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        const data = await parseUpstreamJson(response);
        res.json(data);
        return;
      }
    } catch {
      // Fall back cleanly to curated hotel facts when FastAPI is unavailable
    }
    res.json(HOTEL_KNOWLEDGE_BASE);
  });

  // Chat (Non-Streaming): Proxied to Python FastAPI RAG Backend with cookie/rate-limit forwarding
  app.post('/api/chat', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      message?: unknown;
      history?: unknown;
      conversation_history?: unknown;
      session_id?: unknown;
      top_k?: unknown;
      preferred_language?: unknown;
    };

    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (!rawMessage) {
      res.status(400).json({ error: 'Please enter a question for the hotel assistant.' });
      return;
    }
    if (rawMessage.length > 1000) {
      res.status(400).json({ error: 'Question is too long. Please keep inquiries under 1,000 characters.' });
      return;
    }

    await proxyJsonRequest(req, res, config, {
      method: 'POST',
      upstreamPath: '/api/chat',
      routeLabel: 'POST /api/chat',
      gatewayMessage:
        'Unable to reach the Grandora Hotel AI concierge backend right now. Please try again shortly or call Front Desk at 9692229676.',
      timeoutMessage: 'The Grandora Hotel AI concierge took too long to respond. Please try again.',
      body: {
        message: rawMessage,
        session_id: body.session_id ?? null,
        conversation_history: body.conversation_history ?? body.history ?? [],
        top_k: typeof body.top_k === 'number' ? body.top_k : 4,
        preferred_language:
          typeof body.preferred_language === 'string' ? body.preferred_language : 'English',
      },
      forwardCookies: true,
      includeCookies: true,
      timeoutMs: config.requestTimeoutMs,
    });
  });

  // Streaming Chat (SSE): Zero-buffering proxy with upstream abort on client disconnect & clean timeout handling
  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    if (!verifyCookieCsrfOrigin(req, res, config)) {
      return;
    }

    const body = (req.body || {}) as {
      message?: unknown;
      history?: unknown;
      conversation_history?: unknown;
      session_id?: unknown;
      top_k?: unknown;
      preferred_language?: unknown;
    };

    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (!rawMessage) {
      res.status(400).json({ error: 'Please enter a question for the hotel assistant.' });
      return;
    }
    if (rawMessage.length > 1000) {
      res.status(400).json({ error: 'Question is too long. Please keep inquiries under 1,000 characters.' });
      return;
    }

    const abortController = new AbortController();
    let timedOut = false;
    let clientDisconnected = false;

    const timeoutId = setTimeout(() => {
      timedOut = true;
      abortController.abort(new Error('UpstreamStreamTimeout'));
    }, config.streamTimeoutMs);

    const onDisconnect = () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        clearTimeout(timeoutId);
        abortController.abort(new Error('ClientDisconnected'));
      }
    };
    req.on('aborted', onDisconnect);
    res.on('close', onDisconnect);

    try {
      const headers = buildForwardHeaders(req, config, true, true);
      headers['Accept'] = 'text/event-stream';

      const fastApiResponse = await fetch(`${config.fastapiUrl}/api/chat/stream`, {
        method: 'POST',
        headers,
        signal: abortController.signal,
        body: JSON.stringify({
          message: rawMessage,
          session_id: body.session_id ?? null,
          conversation_history: body.conversation_history ?? body.history ?? [],
          top_k: typeof body.top_k === 'number' ? body.top_k : 4,
          preferred_language:
            typeof body.preferred_language === 'string' ? body.preferred_language : 'English',
          stream: true,
        }),
      });

      forwardResponseHeaders(fastApiResponse, res, true);

      if (!fastApiResponse.ok || !fastApiResponse.body) {
        clearTimeout(timeoutId);
        const errPayload = await parseUpstreamJson(fastApiResponse);
        res.status(fastApiResponse.status).json(errPayload);
        return;
      }

      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const reader = fastApiResponse.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.length > 0 && !clientDisconnected && !res.writableEnded) {
            res.write(Buffer.from(value));
          }
        }
      } finally {
        clearTimeout(timeoutId);
        reader.releaseLock();
      }

      if (!res.writableEnded) {
        res.end();
      }
    } catch (error) {
      clearTimeout(timeoutId);
      if (clientDisconnected) {
        if (!res.writableEnded) res.end();
        return;
      }

      if (!res.headersSent) {
        if (timedOut || isTimeoutError(error)) {
          res.status(504).json({
            error: 'AI concierge stream timed out. Please try again.',
          });
          return;
        }
        const errName = error instanceof Error ? error.name : 'UnknownError';
        console.error(`Gateway SSE error on POST /api/chat/stream [${errName}]`);
        res.status(502).json({
          error: 'Unable to reach the Grandora Hotel AI concierge stream right now. Please try again.',
        });
        return;
      }

      // Preserve Phase 1 partial-response safety: signal structured interruption without appending fallback content
      if (!res.writableEnded) {
        const msg = timedOut
          ? 'Streaming response timed out before completion.'
          : 'Streaming connection interrupted before completion.';
        res.write(`data: ${JSON.stringify({ type: 'error', message: msg, partial: true })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    } finally {
      req.off('aborted', onDisconnect);
      res.off('close', onDisconnect);
    }
  });

  // Chat Sessions & History
  app.get('/api/chat/sessions', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'GET',
      upstreamPath: '/api/chat/sessions',
      routeLabel: 'GET /api/chat/sessions',
      gatewayMessage: 'Chat session service unavailable.',
      timeoutMessage: 'Chat session request timed out.',
      includeQuery: true,
      forwardCookies: true,
    });
  });

  app.get('/api/chat/history/:sessionId', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'GET',
      upstreamPath: `/api/chat/history/${encodeURIComponent(req.params.sessionId)}`,
      routeLabel: 'GET /api/chat/history/:sessionId',
      gatewayMessage: 'Chat history service unavailable.',
      timeoutMessage: 'Chat history request timed out.',
      forwardCookies: true,
      includeCookies: true,
    });
  });

  app.delete('/api/chat/history/:sessionId', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'DELETE',
      upstreamPath: `/api/chat/history/${encodeURIComponent(req.params.sessionId)}`,
      routeLabel: 'DELETE /api/chat/history/:sessionId',
      gatewayMessage: 'Chat history service unavailable.',
      timeoutMessage: 'Chat history deletion timed out.',
      forwardCookies: true,
      includeCookies: true,
    });
  });

  // Guest Feedback (Public submission + Admin listing/summary)
  app.post('/api/feedback', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'POST',
      upstreamPath: '/api/feedback',
      routeLabel: 'POST /api/feedback',
      gatewayMessage: 'Feedback service unavailable right now.',
      timeoutMessage: 'Feedback submission timed out.',
      body: req.body ?? {},
      forwardCookies: true,
    });
  });

  app.get('/api/feedback/summary', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'GET',
      upstreamPath: '/api/feedback/summary',
      routeLabel: 'GET /api/feedback/summary',
      gatewayMessage: 'Feedback summary service unavailable.',
      timeoutMessage: 'Feedback summary request timed out.',
      includeQuery: true,
    });
  });

  app.get('/api/feedback', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'GET',
      upstreamPath: '/api/feedback',
      routeLabel: 'GET /api/feedback',
      gatewayMessage: 'Feedback service unavailable.',
      timeoutMessage: 'Feedback listing request timed out.',
      includeQuery: true,
    });
  });

  // Inquiries: Proxied to Python FastAPI backend
  app.post('/api/inquiries', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Partial<InquirySubmission>;
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const checkInDate = typeof body.checkInDate === 'string' ? body.checkInDate.trim() : '';
    const checkOutDate = typeof body.checkOutDate === 'string' ? body.checkOutDate.trim() : '';

    if (req.headers.authorization?.trim()) {
      if (!fullName || fullName.length < 2) {
        res.status(400).json({ error: 'Please provide your full name.' });
        return;
      }

      if (!email || !isValidEmail(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }

      if (checkInDate && checkOutDate && checkOutDate <= checkInDate) {
        res.status(400).json({ error: 'Check-out date must be after the check-in date.' });
        return;
      }
    }

    await proxyJsonRequest(req, res, config, {
      method: 'POST',
      upstreamPath: '/api/inquiries',
      routeLabel: 'POST /api/inquiries',
      gatewayMessage:
        'Inquiry database service is temporarily unavailable. Please retry in a moment or call Front Desk directly at 9692229676.',
      timeoutMessage: 'Inquiry submission timed out. Please check your connection and try again.',
      body,
    });
  });

  // Admin / Protected: List inquiries (Requires Admin JWT)
  app.get('/api/inquiries', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'GET',
      upstreamPath: '/api/inquiries',
      routeLabel: 'GET /api/inquiries',
      gatewayMessage: 'FastAPI inquiry service unavailable.',
      timeoutMessage: 'Inquiry listing request timed out.',
      includeQuery: true,
    });
  });

  // Admin / Protected: Inquiry Statistics
  app.get('/api/inquiries/stats', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'GET',
      upstreamPath: '/api/inquiries/stats',
      routeLabel: 'GET /api/inquiries/stats',
      gatewayMessage: 'FastAPI inquiry service unavailable.',
      timeoutMessage: 'Inquiry stats request timed out.',
    });
  });

  // Admin / Protected: Global Inquiry Analytics
  app.get('/api/inquiries/analytics', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'GET',
      upstreamPath: '/api/inquiries/analytics',
      routeLabel: 'GET /api/inquiries/analytics',
      gatewayMessage: 'FastAPI inquiry analytics service unavailable.',
      timeoutMessage: 'Inquiry analytics request timed out.',
      includeQuery: true,
    });
  });

  // Guest / Protected: List current guest's inquiries
  app.get('/api/inquiries/my', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'GET',
      upstreamPath: '/api/inquiries/my',
      routeLabel: 'GET /api/inquiries/my',
      gatewayMessage: 'FastAPI inquiry service unavailable.',
      timeoutMessage: 'Inquiry listing request timed out.',
    });
  });

  // Guest / Protected: Claim an unowned inquiry using single-use claimToken
  app.post('/api/inquiries/claim', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'POST',
      upstreamPath: '/api/inquiries/claim',
      routeLabel: 'POST /api/inquiries/claim',
      gatewayMessage: 'FastAPI inquiry service unavailable.',
      timeoutMessage: 'Inquiry claim request timed out.',
      body: req.body ?? {},
    });
  });

  // Guest / Admin Protected: Get inquiry by reference ID
  app.get('/api/inquiries/:referenceId', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'GET',
      upstreamPath: `/api/inquiries/${encodeURIComponent(req.params.referenceId)}`,
      routeLabel: 'GET /api/inquiries/:referenceId',
      gatewayMessage: 'FastAPI inquiry service unavailable.',
      timeoutMessage: 'Inquiry detail request timed out.',
    });
  });

  // Admin / Protected: Update inquiry status
  app.patch('/api/inquiries/:referenceId', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'PATCH',
      upstreamPath: `/api/inquiries/${encodeURIComponent(req.params.referenceId)}`,
      routeLabel: 'PATCH /api/inquiries/:referenceId',
      gatewayMessage: 'FastAPI inquiry service unavailable.',
      timeoutMessage: 'Inquiry update request timed out.',
      body: req.body ?? {},
    });
  });

  // Admin / Protected: Delete inquiry
  app.delete('/api/inquiries/:referenceId', async (req: Request, res: Response) => {
    await proxyJsonRequest(req, res, config, {
      method: 'DELETE',
      upstreamPath: `/api/inquiries/${encodeURIComponent(req.params.referenceId)}`,
      routeLabel: 'DELETE /api/inquiries/:referenceId',
      gatewayMessage: 'FastAPI inquiry service unavailable.',
      timeoutMessage: 'Inquiry deletion request timed out.',
    });
  });

  // Unknown API route or unsupported HTTP method fallback (never serve SPA index.html for /api/*)
  app.use('/api', (req: Request, res: Response) => {
    const cleanPath = req.originalUrl.split('?')[0];
    const matchedRoute = API_ROUTE_METHODS.find((route) => route.pattern.test(cleanPath));
    if (matchedRoute) {
      res.setHeader('Allow', matchedRoute.methods.join(', '));
      res.status(405).json({
        error: `Method ${req.method} is not allowed for this API endpoint.`,
      });
      return;
    }
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Consistent JSON error handler for malformed JSON bodies or oversized payloads
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.originalUrl.startsWith('/api')) {
      next(err);
      return;
    }
    const errObj = err as { type?: string; status?: number };
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      res.status(413).json({ error: 'Request payload exceeds maximum allowed size (1 MB).' });
      return;
    }
    if (err instanceof SyntaxError && errObj?.status === 400) {
      res.status(400).json({ error: 'Malformed JSON request payload.' });
      return;
    }
    res.status(500).json({ error: 'Unexpected API gateway error.' });
  });

  // Production static SPA delivery (registered here when enableFrontend=true so isolated tests work synchronously)
  if (config.enableFrontend && config.isProduction) {
    app.use(express.static(config.distDir, { maxAge: '7d' }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(config.distDir, 'index.html'));
    });
  }

  return app;
}

export async function createServerApp(options: GatewayOptions = {}): Promise<express.Express> {
  const config = resolveGatewayConfig(options);
  const app = createGatewayApp({ ...options, enableFrontend: config.isProduction && config.enableFrontend });

  if (config.enableFrontend && !config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  return app;
}

async function startServer() {
  const config = resolveGatewayConfig();
  const app = await createServerApp({ enableFrontend: true });
  const PORT = Number(process.env.PORT) || 3000;

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `The Grandora Hotel server listening on http://0.0.0.0:${PORT} (Proxying API to ${config.fastapiUrl})`
    );
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}. Closing Grandora Hotel server gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const currentModulePath = path.resolve(fileURLToPath(import.meta.url));
if (invokedPath && invokedPath === currentModulePath) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
