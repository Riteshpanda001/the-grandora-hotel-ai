import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  RotateCcw,
  BookOpen,
  AlertCircle,
  Loader2,
  Move,
  ChevronDown,
  ChevronRight,
  Settings,
  Minus,
  Minimize2,
  Languages,
} from 'lucide-react';
import type { ChatMessage } from '../types/hotel.ts';

interface AiAssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  queuedPrompt: string | null;
  onConsumeQueuedPrompt: () => void;
}

function createWelcomeMessage(): ChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    content: 'How can I help you?',
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

function FormattedReply({ text }: { text: string }) {
  const lines = text.split('\n');

  return (
    <div className="space-y-2 text-sm leading-relaxed text-white">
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
              <span aria-hidden="true" className="text-[#5EEAD4] font-bold mt-0.5">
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
  const [isExpanded, setIsExpanded] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState('English');
  const [showAdditionalContent, setShowAdditionalContent] = useState(false);
  const [additionalLanguages, setAdditionalLanguages] = useState<string[]>([]);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen && !showSettings) {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [isOpen, showSettings]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showSettings) {
          setShowSettings(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showSettings, onClose]);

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

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const handleApplySettings = () => {
    setShowSettings(false);
    setMessages((prev) => [
      ...prev,
      {
        id: `lang-${Date.now()}`,
        role: 'assistant',
        content: `Language preference updated to ${selectedLanguage}. How can I help you?`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Digital Assistant"
      className="fixed inset-0 sm:inset-auto sm:bottom-5 sm:right-5 z-50 flex sm:block items-end sm:items-auto bg-black/40 sm:bg-transparent backdrop-blur-xs sm:backdrop-blur-none"
      onClick={onClose}
    >
      <div
        className={`w-full sm:w-[420px] ${
          isExpanded ? 'sm:w-[560px] sm:h-[700px]' : 'sm:h-[580px]'
        } h-[85vh] sm:max-h-[88vh] bg-[#F4F5F0] rounded-t-2xl sm:rounded-2xl border border-gray-300 shadow-2xl flex flex-col overflow-hidden transition-all duration-200`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dark Navy Top Header Bar */}
        <div className="h-10 px-4 bg-[#060D24] flex items-center justify-between text-white shrink-0 select-none">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#5EEAD4] animate-pulse" />
            <span className="text-xs font-medium tracking-wide text-white/90">Digital Assistant</span>
          </div>

          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              aria-label={isExpanded ? 'Restore size' : 'Expand window'}
              title={isExpanded ? 'Restore size' : 'Expand window'}
              className="text-white/80 hover:text-white transition-colors cursor-pointer"
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Move className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setShowSettings((prev) => !prev)}
              aria-label="Settings"
              title="Settings"
              className={`transition-colors cursor-pointer ${
                showSettings ? 'text-[#5EEAD4]' : 'text-white/80 hover:text-white'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              title="Close"
              className="text-white/80 hover:text-white transition-colors cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Area: Settings View OR Chat View */}
        {showSettings ? (
          /* Settings Panel (matching uploaded Image 2) */
          <div className="flex-1 bg-white p-5 flex flex-col justify-between overflow-y-auto">
            <div>
              {/* Header: Choose your Language */}
              <div className="flex items-center gap-2.5 text-[#060D24]">
                <Languages className="w-5 h-5 text-[#060D24]" />
                <h3 className="font-bold text-base text-[#060D24]">Choose your Language</h3>
              </div>

              {/* Language Dropdown Select */}
              <div className="mt-4">
                <div className="relative inline-block w-40">
                  <select
                    value={selectedLanguage}
                    onChange={(e) => setSelectedLanguage(e.target.value)}
                    className="w-full appearance-none bg-white border border-gray-300 rounded-md px-3 py-2 text-sm text-[#060D24] shadow-xs cursor-pointer focus:outline-none focus:border-[#060D24]"
                  >
                    <option value="English">English</option>
                    <option value="Odia">Odia (ଓଡ଼ିଆ)</option>
                    <option value="Hindi">Hindi (हिन्दी)</option>
                    <option value="Bengali">Bengali (বাংলা)</option>
                    <option value="Telugu">Telugu (తెలుగు)</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-gray-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              {/* Additional Languages Accordion */}
              <div className="mt-8 border-t border-b border-gray-200 py-3.5">
                <button
                  type="button"
                  onClick={() => setShowAdditionalContent((prev) => !prev)}
                  className="flex items-center gap-2 text-xs sm:text-sm text-[#060D24] hover:text-[#1E3A8A] font-normal cursor-pointer w-full text-left"
                >
                  <ChevronRight
                    className={`w-4 h-4 text-gray-600 transition-transform duration-200 shrink-0 ${
                      showAdditionalContent ? 'rotate-90' : ''
                    }`}
                  />
                  <span>Do you want to select additional languages for Content?</span>
                </button>

                {showAdditionalContent && (
                  <div className="mt-3 pl-6 space-y-2">
                    {['Odia', 'Hindi', 'Bengali', 'Telugu'].map((lang) => (
                      <label key={lang} className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={additionalLanguages.includes(lang)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setAdditionalLanguages([...additionalLanguages, lang]);
                            } else {
                              setAdditionalLanguages(additionalLanguages.filter((l) => l !== lang));
                            }
                          }}
                          className="rounded border-gray-300 text-[#060D24] focus:ring-[#060D24]"
                        />
                        <span>{lang}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Note & Apply Button */}
            <div className="pt-6 pb-2 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#060D24] leading-relaxed">
                After changing the application language, the application will reload
              </p>
              <button
                type="button"
                onClick={handleApplySettings}
                className="self-end sm:self-auto px-6 py-2 rounded-md bg-[#5EEAD4] text-[#064E3B] font-medium text-sm hover:bg-[#34D399] transition-colors cursor-pointer shadow-xs"
              >
                Apply
              </button>
            </div>
          </div>
        ) : (
          /* Chat View */
          <>
            {/* Chat Feed */}
            <div className="flex-1 overflow-y-auto px-4 py-2 space-y-4">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl bg-[#1E293B] text-white px-4 py-2.5 text-sm shadow-xs">
                        <p className="leading-relaxed">{msg.content}</p>
                        <p className="mt-1 text-[10px] text-white/60 text-right tabular-nums">
                          {msg.timestamp}
                        </p>
                      </div>
                    </div>
                  );
                }

                if (msg.isError) {
                  return (
                    <div key={msg.id} className="flex justify-start">
                      <div className="max-w-[90%] rounded-xl bg-[#FFF7E6] border border-[#E3B35A] px-3.5 py-2.5 text-xs text-[#1B1F27]">
                        <div className="flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                          <div>
                            <p className="font-semibold text-[#B45309]">Assistant Notice</p>
                            <p className="mt-0.5 text-[#4A5260]">{msg.content}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="flex justify-start items-end gap-2.5">
                    <img
                      src="/assets/ai-concierge-robot.png"
                      alt="Robot Assistant"
                      className="w-8 h-8 rounded-full object-cover shrink-0 border border-teal-300 shadow-xs"
                    />
                    <div className="max-w-[85%] rounded-2xl bg-[#060D24] text-white px-4 py-2.5 shadow-xs">
                      {msg.id === 'welcome' ? (
                        <p className="text-sm font-medium leading-relaxed">{msg.content}</p>
                      ) : (
                        <FormattedReply text={msg.content} />
                      )}

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-white/20 flex items-start gap-1.5 text-[10px] text-white/70">
                          <BookOpen className="w-3 h-3 text-[#5EEAD4] shrink-0 mt-0.5" />
                          <span>
                            <strong className="text-[#5EEAD4]">Knowledge Sources:</strong>{' '}
                            {msg.sources
                              .map((s) =>
                                s.title ||
                                (s.document_name
                                  ? `${s.document_name}${s.page_number ? ` (p.${s.page_number})` : ''}`
                                  : s.chunk_id || 'Hotel Record')
                              )
                              .join(' · ')}
                          </span>
                        </div>
                      )}

                      <p className="mt-1 text-[10px] text-white/50 text-right tabular-nums">
                        {msg.timestamp}
                      </p>
                    </div>
                  </div>
                );
              })}

              {loading && (
                <div className="flex justify-start items-end gap-2.5">
                  <img
                    src="/assets/ai-concierge-robot.png"
                    alt="Robot Assistant"
                    className="w-8 h-8 rounded-full object-cover shrink-0 border border-teal-300 shadow-xs"
                  />
                  <div className="rounded-2xl bg-[#060D24] text-white px-4 py-2.5 inline-flex items-center gap-2 text-xs">
                    <Loader2 className="w-3.5 h-3.5 text-[#5EEAD4] animate-spin" />
                    <span>Thinking...</span>
                  </div>
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>

            {/* Bottom Input Row */}
            <form
              onSubmit={handleSubmit}
              className="px-3 py-2.5 bg-white border-t border-gray-300 flex items-center gap-2 shrink-0"
            >
              <input
                ref={inputRef}
                type="text"
                maxLength={1000}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask Zoiee"
                className="flex-1 bg-transparent px-2 py-1.5 text-sm text-[#1B1F27] placeholder:text-gray-500 focus:outline-none"
              />

              {/* Send navigation arrow */}
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message"
                className="p-1.5 text-[#060D24] hover:text-[#1E3A8A] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="w-6 h-6 transform rotate-45"
                >
                  <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                </svg>
              </button>

              {/* Dark square reset/reload button */}
              <button
                type="button"
                onClick={() => setMessages([createWelcomeMessage()])}
                aria-label="New conversation"
                title="Reset conversation"
                className="w-8 h-8 rounded-md bg-[#060D24] hover:bg-[#152042] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-4 h-4 stroke-[2.5]" />
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
