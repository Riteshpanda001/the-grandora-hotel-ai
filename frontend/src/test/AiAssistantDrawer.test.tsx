import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockAuthState = {
  user: null as { id: string; email?: string } | null,
  session: null as { access_token: string } | null,
  loading: false,
};

vi.mock('../context/AuthContext.tsx', () => ({
  useAuth: () => mockAuthState,
}));

import { AiAssistantDrawer } from '../components/assistant/AiAssistantDrawer.tsx';

function makeSseResponse(chunks: string[]) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('AiAssistantDrawer Step 3 multi-session, auth race, language, and queue regressions', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    mockAuthState.user = null;
    mockAuthState.session = null;
    mockAuthState.loading = false;
  });

  it('waits for auth access_token readiness and clears private state on logout', async () => {
    localStorage.setItem('grandora_chat_sid_guest-1', 'sid_saved_1');
    mockAuthState.user = { id: 'guest-1', email: 'guest1@grandora.test' };
    mockAuthState.session = null;
    mockAuthState.loading = true;

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            role: 'user',
            content: 'Private saved question?',
            timestamp: '2026-12-12T10:00:00Z',
          },
          {
            role: 'assistant',
            content: 'Private saved answer: Check-in is 2:00 PM.',
            sources: [{ document_name: 'KB.pdf', page_number: 6 }],
            timestamp: '2026-12-12T10:00:01Z',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const { rerender } = render(
      <MemoryRouter>
        <AiAssistantDrawer isOpen={true} onClose={vi.fn()} queuedPrompt={null} onConsumeQueuedPrompt={vi.fn()} />
      </MemoryRouter>
    );

    // Must NOT fetch history prematurely while auth is still initializing or token absent
    expect(fetchMock).not.toHaveBeenCalled();

    // Auth finishes and delivers access_token -> now restores history & citations
    mockAuthState.loading = false;
    mockAuthState.session = { access_token: 'jwt-guest-1' };
    rerender(
      <MemoryRouter>
        <AiAssistantDrawer isOpen={true} onClose={vi.fn()} queuedPrompt={null} onConsumeQueuedPrompt={vi.fn()} />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Private saved answer: Check-in is 2:00 PM\./i)).toBeInTheDocument();
    expect(screen.getByText(/KB\.pdf \(p\.6\)/i)).toBeInTheDocument();

    // Logout wipes private conversation immediately from UI
    mockAuthState.user = null;
    mockAuthState.session = null;
    rerender(
      <MemoryRouter>
        <AiAssistantDrawer isOpen={true} onClose={vi.fn()} queuedPrompt={null} onConsumeQueuedPrompt={vi.fn()} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.queryByText(/Private saved answer/i)).not.toBeInTheDocument();
    });
  });

  it('lists previous conversations, switches sessions, deletes with confirmation, and starts New Chat non-destructively', async () => {
    mockAuthState.user = { id: 'guest-2' };
    mockAuthState.session = { access_token: 'jwt-guest-2' };
    localStorage.setItem('grandora_chat_sid_guest-2', 'sid_active');

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method || 'GET';

      if (url.startsWith('/api/chat/history/sid_active') && method === 'GET') {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.startsWith('/api/chat/sessions') && method === 'GET') {
        return new Response(
          JSON.stringify([
            {
              session_id: 'sid_old',
              title: 'Deluxe Room rate inquiry',
              created_at: '2026-12-12T08:00:00Z',
              last_active_at: '2026-12-12T08:05:00Z',
              expires_at: '2026-12-12T12:00:00Z',
              message_count: 2,
            },
          ]),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'X-Total-Count': '1' },
          }
        );
      }
      if (url.startsWith('/api/chat/history/sid_old') && method === 'GET') {
        return new Response(
          JSON.stringify([
            { role: 'user', content: 'Deluxe Room rate?', timestamp: '2026-12-12T08:00:00Z' },
            { role: 'assistant', content: 'Published rate is INR 3,000.', timestamp: '2026-12-12T08:01:00Z' },
          ]),
          { status: 200 }
        );
      }
      if (url.startsWith('/api/chat/history/sid_old') && method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter>
        <AiAssistantDrawer isOpen={true} onClose={vi.fn()} queuedPrompt={null} onConsumeQueuedPrompt={vi.fn()} />
      </MemoryRouter>
    );

    // Open Previous Conversations panel
    fireEvent.click(screen.getByLabelText('Previous conversations'));
    expect(await screen.findByText('Deluxe Room rate inquiry')).toBeInTheDocument();

    // Switch into sid_old
    fireEvent.click(screen.getByText('Deluxe Room rate inquiry'));
    expect(await screen.findByText(/Published rate is INR 3,000\./i)).toBeInTheDocument();

    // Starting New Chat must NOT delete sid_old
    fireEvent.click(screen.getByLabelText('New conversation'));
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/api/chat/history/sid_old'),
      expect.objectContaining({ method: 'DELETE' })
    );

    // Reopen History and delete sid_old via 2-step confirmation
    fireEvent.click(screen.getByLabelText('Previous conversations'));
    fireEvent.click(await screen.findByLabelText(/Delete conversation Deluxe Room rate inquiry/i));
    fireEvent.click(screen.getByLabelText('Confirm delete conversation'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/chat/history/sid_old',
        expect.objectContaining({ method: 'DELETE' })
      );
      expect(screen.queryByText('Deluxe Room rate inquiry')).not.toBeInTheDocument();
    });
  });

  it('persists session_id on non-streaming fallback, sends preferred_language cleanly, and delivers queued prompts without dropping', async () => {
    mockAuthState.user = { id: 'guest-3' };
    mockAuthState.session = { access_token: 'jwt-guest-3' };
    localStorage.setItem('grandora_chat_sid_guest-3', 'sid_initial');

    const consumeMock = vi.fn();
    let capturedChatBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith('/api/chat/history/')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url === '/api/chat/stream') {
        // Trigger fallback to /api/chat
        return new Response(JSON.stringify({ error: 'Stream unsupported' }), { status: 503 });
      }
      if (url === '/api/chat') {
        capturedChatBody = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({
            session_id: 'sid_persisted_fallback',
            message: 'चेक-इन 2:00 PM है।',
            sources: [{ document_name: 'KB.pdf', page_number: 6 }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter>
        <AiAssistantDrawer
          isOpen={true}
          onClose={vi.fn()}
          queuedPrompt="What is check-in time?"
          onConsumeQueuedPrompt={consumeMock}
        />
      </MemoryRouter>
    );

    // Wait for queued prompt to deliver via fallback cleanly & persist session_id
    expect(await screen.findByText(/चेक-इन 2:00 PM है।/i)).toBeInTheDocument();
    expect(consumeMock).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('grandora_chat_sid_guest-3')).toBe('sid_persisted_fallback');
    expect(capturedChatBody?.['preferred_language']).toBe('English');

    // Change language preference to Hindi (nonfunctional reference checkboxes are absent)
    fireEvent.click(screen.getByLabelText('Language settings'));
    expect(screen.queryByText(/Select additional reference languages/i)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Assistant language'), { target: { value: 'Hindi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(localStorage.getItem('grandora_chat_lang')).toBe('Hindi');

    // Next message passes preferred_language='Hindi' without modifying user message text
    const input = screen.getByLabelText('Ask the Grandora Digital Assistant');
    fireEvent.change(input, { target: { value: 'Pool hours?' } });
    fireEvent.click(screen.getByLabelText('Send message'));

    await waitFor(() => {
      expect(capturedChatBody?.['message']).toBe('Pool hours?');
      expect(capturedChatBody?.['preferred_language']).toBe('Hindi');
    });
  });

  it('preserves partially streamed text without appending fallback when an SSE error event occurs', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeSseResponse([
        'data: {"type":"meta","session_id":"sid_partial"}\n\n',
        'data: {"type":"token","text":"Deluxe Room rate is INR 3,000 "}\n\n',
        'data: {"type":"error","message":"Stream interrupted before completion.","partial":true}\n\n',
      ])
    );

    render(
      <MemoryRouter>
        <AiAssistantDrawer isOpen={true} onClose={vi.fn()} queuedPrompt={null} onConsumeQueuedPrompt={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Ask the Grandora Digital Assistant'), {
      target: { value: 'Room rate?' },
    });
    fireEvent.click(screen.getByLabelText('Send message'));

    expect(await screen.findByText(/Deluxe Room rate is INR 3,000/i)).toBeInTheDocument();
    expect(await screen.findByText(/Stream interrupted before completion\./i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry Request/i })).toBeInTheDocument();
  });

  it('displays visible error notice when feedback submission fails and prevents duplicate rating clicks', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        makeSseResponse([
          'data: {"type":"meta","session_id":"sid_fb"}\n\n',
          'data: {"type":"token","text":"Breakfast is complimentary."}\n\n',
          'data: [DONE]\n\n',
        ])
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'Rate limit exceeded' }), { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'fb_ok', status: 'recorded' }), { status: 201 }));

    render(
      <MemoryRouter>
        <AiAssistantDrawer isOpen={true} onClose={vi.fn()} queuedPrompt={null} onConsumeQueuedPrompt={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Ask the Grandora Digital Assistant'), {
      target: { value: 'Is breakfast free?' },
    });
    fireEvent.click(screen.getByLabelText('Send message'));
    expect(await screen.findByText(/Breakfast is complimentary\./i)).toBeInTheDocument();

    // First click fails (429) -> visible notice shown
    fireEvent.click(screen.getByLabelText('Helpful response'));
    expect(await screen.findByText(/Rate limit exceeded/i)).toBeInTheDocument();

    // Retry succeeds -> shows confirmation and subsequent identical click is ignored (no duplicate POST)
    fireEvent.click(screen.getByLabelText('Helpful response'));
    expect(await screen.findByText(/Feedback recorded\. Thank you\./i)).toBeInTheDocument();
    const callsBeforeDup = fetchMock.mock.calls.filter((c) => c[0] === '/api/feedback').length;
    fireEvent.click(screen.getByLabelText('Helpful response'));
    const callsAfterDup = fetchMock.mock.calls.filter((c) => c[0] === '/api/feedback').length;
    expect(callsAfterDup).toBe(callsBeforeDup);
  });
});
