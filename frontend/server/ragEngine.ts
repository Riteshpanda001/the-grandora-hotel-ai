/**
 * @deprecated
 * Authoritative RAG processing and vector indexing has been consolidated into the Python FastAPI
 * backend located at `backend/app/rag/`.
 *
 * Requests from the frontend React UI (`AiAssistantDrawer`) and Express proxy (`server.ts`)
 * are forwarded directly to the FastAPI `/api/chat` and `/api/inquiries` endpoints.
 *
 * This file is retained as an operational stub to ensure backwards compatibility with any
 * external scripts or legacy test fixtures.
 */

import type { ChatSourceCitation } from '../src/types/hotel.ts';

export interface GroundedReplyResult {
  reply: string;
  sources: ChatSourceCitation[];
  modelUsed: string;
  warnings?: string[];
}

export async function generateGroundedHotelReply(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }> = []
): Promise<GroundedReplyResult> {
  const backendUrl = process.env.FASTAPI_URL || process.env.BACKEND_URL || 'http://127.0.0.1:8000';

  try {
    const response = await fetch(`${backendUrl}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message,
        conversation_history: history,
        top_k: 4,
      }),
    });

    if (response.ok) {
      const data = await response.json();
      return {
        reply: data.message || data.reply || '',
        sources: data.sources || [],
        modelUsed: data.model_used || 'FastAPI RAG',
      };
    }
  } catch {
    // If backend is not reachable
  }

  return {
    reply:
      'The authoritative Grandora Hotel AI Concierge is running via the Python FastAPI backend. ' +
      'Please ensure the FastAPI service is active at http://127.0.0.1:8000. ' +
      'For immediate assistance, please call the 24-hour Front Desk at 9692229676.',
    sources: [],
    modelUsed: 'Fallback Notice (FastAPI Backend Required)',
  };
}
