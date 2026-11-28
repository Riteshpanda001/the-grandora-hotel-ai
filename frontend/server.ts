import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { HOTEL_KNOWLEDGE_BASE } from './server/knowledgeBase.ts';
import type { InquirySubmission } from './src/types/hotel.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Target authoritative Python FastAPI RAG backend
const FASTAPI_URL = process.env.FASTAPI_URL || process.env.BACKEND_URL || 'http://127.0.0.1:8000';

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  // Health check: report proxy status and probe Python FastAPI backend
  app.get('/api/health', async (_req, res) => {
    try {
      const response = await fetch(`${FASTAPI_URL}/api/health`, { method: 'GET' });
      if (response.ok) {
        const backendHealth = await response.json();
        res.json({
          ok: true,
          service: 'The Grandora Hotel Frontend Proxy',
          fastapi_backend: {
            status: 'online',
            url: FASTAPI_URL,
            ...backendHealth,
          },
        });
        return;
      }
      res.json({
        ok: true,
        service: 'The Grandora Hotel Frontend Proxy',
        fastapi_backend: {
          status: 'degraded',
          url: FASTAPI_URL,
          statusCode: response.status,
        },
      });
    } catch {
      res.json({
        ok: true,
        service: 'The Grandora Hotel Frontend Proxy',
        fastapi_backend: {
          status: 'offline',
          url: FASTAPI_URL,
          note: 'FastAPI backend is offline or starting up.',
        },
      });
    }
  });

  // Hotel Info: Authoritative endpoint from Python FastAPI backend with local fallback
  app.get('/api/hotel-info', async (_req, res) => {
    try {
      const response = await fetch(`${FASTAPI_URL}/api/hotel-info`, { method: 'GET' });
      if (response.ok) {
        const data = await response.json();
        res.json(data);
        return;
      }
    } catch {
      // Fallback to validated local knowledge base if backend is starting
    }
    res.json(HOTEL_KNOWLEDGE_BASE);
  });

  // Chat: Proxied exclusively to Python FastAPI RAG Backend
  app.post('/api/chat', async (req, res) => {
    try {
      const body = req.body as {
        message?: unknown;
        history?: unknown;
        conversation_history?: unknown;
        session_id?: unknown;
        top_k?: unknown;
      };

      const rawMessage = typeof body?.message === 'string' ? body.message.trim() : '';
      if (!rawMessage) {
        res.status(400).json({ error: 'Please enter a question for the hotel assistant.' });
        return;
      }

      if (rawMessage.length > 1000) {
        res.status(400).json({ error: 'Question is too long. Please keep inquiries under 1,000 characters.' });
        return;
      }

      // Forward to authoritative Python FastAPI RAG backend
      const fastApiResponse = await fetch(`${FASTAPI_URL}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          message: rawMessage,
          session_id: body.session_id ?? null,
          conversation_history: body.conversation_history ?? body.history ?? [],
          top_k: typeof body.top_k === 'number' ? body.top_k : 4,
        }),
      });

      const responseData = await fastApiResponse.json();
      res.status(fastApiResponse.status).json(responseData);
    } catch (error) {
      console.error('Error forwarding chat request to FastAPI backend:', error);
      res.status(503).json({
        error: `Unable to reach the Grandora Hotel Python AI backend at ${FASTAPI_URL}. Please ensure the FastAPI server is running.`,
      });
    }
  });

  // Inquiries: Proxied to Python FastAPI backend for persistent atomic storage
  app.post('/api/inquiries', async (req, res) => {
    const body = req.body as Partial<InquirySubmission>;
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const checkInDate = typeof body.checkInDate === 'string' ? body.checkInDate.trim() : '';
    const checkOutDate = typeof body.checkOutDate === 'string' ? body.checkOutDate.trim() : '';

    if (!fullName || fullName.length < 2) {
      res.status(400).json({ error: 'Please provide your full name.' });
      return;
    }

    if (!email || !isValidEmail(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    if (checkInDate && checkOutDate && new Date(checkOutDate) <= new Date(checkInDate)) {
      res.status(400).json({ error: 'Check-out date must be after the check-in date.' });
      return;
    }

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      };
      if (req.headers.authorization) {
        headers['Authorization'] = String(req.headers.authorization);
      }

      const fastApiResponse = await fetch(`${FASTAPI_URL}/api/inquiries`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      const responseData = await fastApiResponse.json();
      res.status(fastApiResponse.status).json(responseData);
    } catch {
      // Fallback local response if FastAPI is temporarily unavailable
      const referenceId = `GRD-${Date.now().toString().slice(-6)}`;
      const receivedAt = new Date().toISOString();
      res.status(201).json({
        referenceId,
        statusLabel: 'Pending Confirmation',
        receivedAt,
        message: `Thank you, ${fullName}. Your inquiry has been received and queued for confirmation by our Front Desk (Phone: 9692229676).`,
      });
    }
  });

  // Admin / Protected: List inquiries (Requires Admin JWT)
  app.get('/api/inquiries', async (req, res) => {
    try {
      const url = new URL(`${FASTAPI_URL}/api/inquiries`);
      for (const [key, val] of Object.entries(req.query)) {
        if (typeof val === 'string') url.searchParams.set(key, val);
      }

      const headers: Record<string, string> = { 'Accept': 'application/json' };
      if (req.headers.authorization) {
        headers['Authorization'] = String(req.headers.authorization);
      }

      const fastApiResponse = await fetch(url.toString(), {
        method: 'GET',
        headers,
      });

      const data = await fastApiResponse.json();
      res.status(fastApiResponse.status).json(data);
    } catch (error) {
      res.status(503).json({ error: 'FastAPI inquiry service unavailable.' });
    }
  });

  // Admin / Protected: Inquiry Statistics
  app.get('/api/inquiries/stats', async (req, res) => {
    try {
      const headers: Record<string, string> = { 'Accept': 'application/json' };
      if (req.headers.authorization) {
        headers['Authorization'] = String(req.headers.authorization);
      }

      const fastApiResponse = await fetch(`${FASTAPI_URL}/api/inquiries/stats`, {
        method: 'GET',
        headers,
      });

      const data = await fastApiResponse.json();
      res.status(fastApiResponse.status).json(data);
    } catch (error) {
      res.status(503).json({ error: 'FastAPI inquiry service unavailable.' });
    }
  });

  // Guest / Protected: List current guest's inquiries (Requires Authenticated JWT)
  app.get('/api/inquiries/my', async (req, res) => {
    try {
      const headers: Record<string, string> = { 'Accept': 'application/json' };
      if (req.headers.authorization) {
        headers['Authorization'] = String(req.headers.authorization);
      }

      const fastApiResponse = await fetch(`${FASTAPI_URL}/api/inquiries/my`, {
        method: 'GET',
        headers,
      });

      const data = await fastApiResponse.json();
      res.status(fastApiResponse.status).json(data);
    } catch (error) {
      res.status(503).json({ error: 'FastAPI inquiry service unavailable.' });
    }
  });

  // Guest / Admin Protected: Get inquiry by reference ID
  app.get('/api/inquiries/:referenceId', async (req, res) => {
    try {
      const headers: Record<string, string> = { 'Accept': 'application/json' };
      if (req.headers.authorization) {
        headers['Authorization'] = String(req.headers.authorization);
      }

      const fastApiResponse = await fetch(`${FASTAPI_URL}/api/inquiries/${req.params.referenceId}`, {
        method: 'GET',
        headers,
      });

      const data = await fastApiResponse.json();
      res.status(fastApiResponse.status).json(data);
    } catch (error) {
      res.status(503).json({ error: 'FastAPI inquiry service unavailable.' });
    }
  });

  // Admin / Protected: Update inquiry status (Requires Admin JWT)
  app.patch('/api/inquiries/:referenceId', async (req, res) => {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      };
      if (req.headers.authorization) {
        headers['Authorization'] = String(req.headers.authorization);
      }

      const fastApiResponse = await fetch(`${FASTAPI_URL}/api/inquiries/${req.params.referenceId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(req.body),
      });

      const data = await fastApiResponse.json();
      res.status(fastApiResponse.status).json(data);
    } catch (error) {
      res.status(503).json({ error: 'FastAPI inquiry service unavailable.' });
    }
  });

  // Admin / Protected: Delete inquiry (Requires Admin JWT)
  app.delete('/api/inquiries/:referenceId', async (req, res) => {
    try {
      const headers: Record<string, string> = { 'Accept': 'application/json' };
      if (req.headers.authorization) {
        headers['Authorization'] = String(req.headers.authorization);
      }

      const fastApiResponse = await fetch(`${FASTAPI_URL}/api/inquiries/${req.params.referenceId}`, {
        method: 'DELETE',
        headers,
      });

      const data = await fastApiResponse.json();
      res.status(fastApiResponse.status).json(data);
    } catch (error) {
      res.status(503).json({ error: 'FastAPI inquiry service unavailable.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`The Grandora Hotel server listening on http://0.0.0.0:${PORT} (Proxying API to ${FASTAPI_URL})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
