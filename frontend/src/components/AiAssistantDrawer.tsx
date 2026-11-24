import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  X,
  Send,
  RotateCcw,
  BookOpen,
  AlertCircle,
  MessageSquareText,
  Loader2,
} from 'lucide-react';
import type { ChatMessage } from '../types/hotel.ts';

interface AiAssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  queuedPrompt: string | null;
  onConsumeQueuedPrompt: () => void;
}

const SUGGESTED_QUESTIONS = [
  'What are the check-in and check-out times?',
  'What are the published room rates and occupancies?',
  'What are the restaurant and room service timings?',
  'Explain your cancellation and refund policy.',
  'What is the policy for day and overnight visitors?',
  'How far is the railway station and airport?',
];

function createWelcomeMessage(): ChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    content:
      'Welcome to The Grandora Hotel Information Assistant. I answer questions strictly from our official hotel knowledge base covering room categories, published rates, facilities, dining hours, stay policies, and transit connections in Brahmapur (Berhampur), Odisha. How may I assist you today?',
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

function FormattedReply({ text }: { text: string }) {
  const lines = text.split('\n');

  return (
    <div className="space-y-2 text-sm leading-relaxed text-[#1B1F27]">
      {lines.map((rawLine, index) => {
        const trimmed = rawLine.trim();
        if (!trimmed) {
          return <div key={index} className="h-1" />;
        }

        const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('* ');
        const cleanText = (isBullet ? trimmed.slice(2) : trimmed).replace(/\*\*(.*?)\*\*/g, '$1');

        if (isBullet) {
          return (
            <div key={index} className="flex items-start gap-2 pl-1">
              <span aria-hidden="true" className="text-[#B08D57] font-bold mt-0.5">
                ·
              </span>
              <span>{cleanText}</span>
            </div>
          );
        }

        return <p key={index}>{cleanText}</p>;
      })}
    </div>
  );
}

export function AiAssistantDrawer({
  isOpen,
  onClose,
  queuedPrompt,
  onConsumeQueuedPrompt,
}: AiAssistantDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([createWelcomeMessage()]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [isOpen]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const sendMessage = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const historyPayload = messages
      .filter((m) => m.id !== 'welcome' && !m.isError)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          conversation_history: historyPayload,
          history: historyPayload,
          top_k: 4,
        }),
      });

      const data = (await response.json()) as {
        message?: string;
        reply?: string;
        sources?: ChatMessage['sources'];
        model_used?: string;
        response_time_ms?: number;
        error?: string;
        detail?: string;
      };

      const finalReply = data.message || data.reply;
      if (!response.ok || !finalReply) {
        throw new Error(data.error || data.detail || 'Unable to generate a hotel information response.');
      }

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: finalReply,
        sources: data.sources ?? [],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errorMessage =
        err instanceof Error
          ? err.message
          : 'Unable to reach the hotel information assistant right now.';

      setMessages((prev) => [
        ...prev,
        {
          id: `error-${Date.now()}`,
          role: 'assistant',
          content: errorMessage,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && queuedPrompt) {
      const promptToSend = queuedPrompt;
      onConsumeQueuedPrompt();
      void sendMessage(promptToSend);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, queuedPrompt]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-[#1F3A5F]/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-xl bg-white h-full border-l border-[#C9D1DC] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#1F3A5F] text-white flex items-center justify-between gap-4 border-b border-[#B08D57]/40 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-md border border-[#B08D57]/60 bg-[#1F3A5F] flex items-center justify-center shrink-0">
              <MessageSquareText className="w-4 h-4 text-[#E5C996]" />
            </div>
            <div className="min-w-0">
              <h2
                id="ai-drawer-title"
                className="font-serif text-lg font-semibold text-white truncate"
              >
                Grandora AI Hotel Assistant
              </h2>
              <p className="text-xs text-white/75 truncate">
                Grounded in verified hotel rooms, dining &amp; policy records
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMessages([createWelcomeMessage()])}
              title="Reset conversation"
              aria-label="Reset conversation"
              className="p-2 rounded-md text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Assistant"
              className="p-2 rounded-md text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Suggested Queries Strip */}
        <div className="px-5 py-3 bg-[#F3F5F8] border-b border-[#C9D1DC] shrink-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4A5260] mb-2">
            Suggested Inquiries
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => void sendMessage(q)}
                className="px-2.5 py-1 rounded-md bg-white border border-[#C9D1DC] text-xs text-[#1F3A5F] hover:border-[#B08D57] hover:text-[#B08D57] disabled:opacity-50 transition-colors text-left cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4 bg-white">
          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-lg bg-[#1F3A5F] text-white px-4 py-3 text-sm leading-relaxed">
                    <p>{msg.content}</p>
                    <p className="mt-1.5 text-[11px] text-white/65 text-right tabular-nums">
                      {msg.timestamp}
                    </p>
                  </div>
                </div>
              );
            }

            if (msg.isError) {
              return (
                <div key={msg.id} className="flex justify-start">
                  <div className="max-w-[90%] rounded-lg bg-[#FFF7E6] border border-[#E3B35A] px-4 py-3 text-sm text-[#1B1F27]">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-[#B45309]">Assistant Unavailable</p>
                        <p className="mt-1 text-xs sm:text-sm text-[#4A5260]">{msg.content}</p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex justify-start">
                <div className="max-w-[92%] rounded-lg bg-[#F3F5F8] border border-[#C9D1DC] px-4 py-3.5">
                  <FormattedReply text={msg.content} />

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-[#C9D1DC] flex items-start gap-2 text-[11px] text-[#4A5260]">
                      <BookOpen className="w-3.5 h-3.5 text-[#B08D57] shrink-0 mt-0.5" />
                      <span>
                        <strong className="font-semibold text-[#1F3A5F]">
                          Knowledge Sources:
                        </strong>{' '}
                        {msg.sources
                          .map((s) => s.title || (s.document_name ? `${s.document_name}${s.page_number ? ` (Page ${s.page_number})` : ''}` : s.chunk_id || 'Official Document'))
                          .join(' · ')}
                      </span>
                    </div>
                  )}

                  <p className="mt-2 text-[11px] text-[#4A5260] tabular-nums">{msg.timestamp}</p>
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="flex justify-start">
              <div className="rounded-lg bg-[#F3F5F8] border border-[#C9D1DC] px-4 py-3 inline-flex items-center gap-2.5 text-sm text-[#4A5260]">
                <Loader2 className="w-4 h-4 text-[#B08D57] animate-spin" />
                <span>Consulting Grandora knowledge base...</span>
              </div>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
          className="p-4 bg-[#F3F5F8] border-t border-[#C9D1DC] shrink-0"
        >
          <div className="flex items-end gap-2.5">
            <div className="flex-1">
              <label htmlFor="ai-assistant-input" className="sr-only">
                Ask The Grandora Hotel AI Assistant
              </label>
              <textarea
                ref={inputRef}
                id="ai-assistant-input"
                rows={2}
                maxLength={1000}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about rooms, rates, dining hours, check-in, or policies..."
                className="w-full resize-none rounded-md border border-[#C9D1DC] bg-white px-3.5 py-2.5 text-sm text-[#1B1F27] focus:outline-2 focus:outline-[#B08D57]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send question"
              className="h-[46px] px-4 rounded-md bg-[#1F3A5F] text-white text-sm font-medium hover:bg-[#2A4B78] disabled:opacity-50 transition-colors inline-flex items-center gap-2 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          <p className="mt-2 text-[11px] text-[#4A5260]">
            Answers are retrieved from verified Grandora Hotel records. Confirmed rates and room
            availability are issued by Reservations.
          </p>
        </form>
      </aside>
    </div>
  );
}
