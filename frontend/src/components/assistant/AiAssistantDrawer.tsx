import {
  useCallback,
  useEffect,
  useRef,
  useState,
  Fragment,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  BookOpen,
  AlertCircle,
  Loader2,
  Move,
  ChevronDown,
  Settings,
  Minus,
  Minimize2,
  Languages,
  Square,
  Copy,
  Check,
  ThumbsUp,
  ThumbsDown,
  RefreshCw,
  Trash2,
  History,
  MessageSquarePlus,
  ArrowLeft,
  Clock,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { ChatMessage, ChatSessionSummary, ChatSourceCitation } from '../../types/hotel.ts';
import { useFocusTrap } from '../../hooks/useFocusTrap.ts';

interface AiAssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  queuedPrompt: string | null;
  onConsumeQueuedPrompt: () => void;
}

type DrawerView = 'chat' | 'history' | 'settings';

const SUPPORTED_LANGUAGES = [
  { value: 'English', label: 'English' },
  { value: 'Hindi', label: 'Hindi (हिन्दी)' },
  { value: 'Odia', label: 'Odia (ଓଡ଼ିଆ)' },
  { value: 'Bengali', label: 'Bengali (বাংলা)' },
  { value: 'Telugu', label: 'Telugu (తెలుగు)' },
] as const;

const LANGUAGE_STORAGE_KEY = 'grandora_chat_lang';
const WELCOME_MSG_CONTENT =
  'Welcome to The Grandora Hotel Digital Assistant. Ask me about rooms, published rates, dining timings, facilities, or hotel policies.';

function createWelcomeMessage(): ChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    content: WELCOME_MSG_CONTENT,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `grandora_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `grandora_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function loadSavedLanguage(): string {
  try {
    const raw = localStorage.getItem(LANGUAGE_STORAGE_KEY) || 'English';
    return SUPPORTED_LANGUAGES.some((l) => l.value === raw) ? raw : 'English';
  } catch {
    return 'English';
  }
}

function formatShortTimestamp(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

/** Safely parses inline Markdown (**bold**, *italic*, `code`, and safe links) into React nodes. */
function renderInlineMarkdown(text: string): ReactNode[] {
  const tokenRegex =
    /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+|tel:[^\s)]+|mailto:[^\s)]+)\))/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={keyIdx++} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={keyIdx++} className="italic text-white/95">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={keyIdx++} className="px-1 py-0.5 rounded bg-white/15 font-mono text-xs text-[#5EEAD4]">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const [, label, href] = linkMatch;
        const safeHref = /^(https?:\/\/|tel:|mailto:)/i.test(href) ? href : '#';
        nodes.push(
          <a
            key={keyIdx++}
            href={safeHref}
            target={safeHref.startsWith('http') ? '_blank' : undefined}
            rel={safeHref.startsWith('http') ? 'noopener noreferrer' : undefined}
            className="underline text-[#5EEAD4] hover:text-white"
          >
            {label}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes.map((n, i) => <Fragment key={i}>{n}</Fragment>);
}

function SafeMarkdownReply({ text, isStreaming }: { text: string; isStreaming?: boolean }) {
  const lines = text.split('\n');

  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-white break-words">
      {lines.map((rawLine, index) => {
        const trimmed = rawLine.trim();
        if (!trimmed) {
          return <div key={index} className="h-1" />;
        }

        if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
          const headingText = trimmed.replace(/^#{2,3}\s+/, '');
          return (
            <h4 key={index} className="font-semibold text-[#5EEAD4] text-sm pt-1">
              {renderInlineMarkdown(headingText)}
            </h4>
          );
        }

        const bulletMatch = trimmed.match(/^([•\-\*]|\d+\.)\s+(.*)$/);
        if (bulletMatch) {
          const marker = bulletMatch[1];
          const body = bulletMatch[2];
          return (
            <div key={index} className="flex items-start gap-2 pl-1">
              <span aria-hidden="true" className="text-[#5EEAD4] font-bold shrink-0 mt-0.5">
                {marker === '-' || marker === '*' || marker === '•' ? '·' : marker}
              </span>
              <span>{renderInlineMarkdown(body)}</span>
            </div>
          );
        }

        return <p key={index}>{renderInlineMarkdown(trimmed)}</p>;
      })}
      {isStreaming && (
        <span
          aria-hidden="true"
          className="inline-block w-1.5 h-4 bg-[#5EEAD4] animate-pulse align-middle ml-1 rounded-xs"
        />
      )}
    </div>
  );
}

export function AiAssistantDrawer({
  isOpen,
  onClose,
  queuedPrompt,
  onConsumeQueuedPrompt,
}: AiAssistantDrawerProps) {
  const { user, session, loading: authLoading } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([createWelcomeMessage()]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedbackPendingId, setFeedbackPendingId] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<{ msgId: string; type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [sessionId, setSessionId] = useState<string>(() => generateSessionId());
  const [isExpanded, setIsExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<DrawerView>('chat');
  const [selectedLanguage, setSelectedLanguage] = useState<string>(() => loadSavedLanguage());
  const [draftLanguage, setDraftLanguage] = useState<string>(() => loadSavedLanguage());

  // Multi-session history state
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [totalSessions, setTotalSessions] = useState(0);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [switchingSessionId, setSwitchingSessionId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useFocusTrap(isOpen, drawerRef);
  const inFlightRef = useRef(false);
  const sessionIdRef = useRef(sessionId);
  const lastAuthUserRef = useRef<string | null>(null);
  const restoredForUserRef = useRef<string | null>(null);
  const dispatchedQueuedRef = useRef<string | null>(null);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  const abortActiveRequest = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    inFlightRef.current = false;
    setLoading(false);
    setStreamingId(null);
  }, []);

  const buildAuthHeaders = useCallback(
    (includeJson = true): Record<string, string> => {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (includeJson) {
        headers['Content-Type'] = 'application/json';
      }
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
      return headers;
    },
    [session?.access_token]
  );

  const persistActiveSessionId = useCallback(
    (sid: string, activeUserId?: string | null) => {
      const uid = activeUserId !== undefined ? activeUserId : user?.id;
      setSessionId(sid);
      sessionIdRef.current = sid;
      if (uid) {
        try {
          localStorage.setItem(`grandora_chat_sid_${uid}`, sid);
        } catch {
          // ignore storage quota errors
        }
      }
    },
    [user?.id]
  );

  // Restore active authenticated guest history safely once auth initialization + token are ready
  useEffect(() => {
    if (authLoading) return;

    const currentUserId = user?.id ?? null;
    const accessToken = session?.access_token ?? null;

    // Account logout or account change: abort active requests & wipe private previous state immediately
    if (lastAuthUserRef.current !== null && lastAuthUserRef.current !== currentUserId) {
      abortActiveRequest();
      restoredForUserRef.current = null;
      setSessions([]);
      setTotalSessions(0);
      setSessionsError(null);
      setConfirmDeleteId(null);
      setFeedbackNotice(null);
      setMessages([createWelcomeMessage()]);
      const freshSid = generateSessionId();
      setSessionId(freshSid);
      sessionIdRef.current = freshSid;
    }
    lastAuthUserRef.current = currentUserId;

    if (!currentUserId || !accessToken) {
      return;
    }

    if (restoredForUserRef.current === currentUserId) {
      return;
    }

    const storageKey = `grandora_chat_sid_${currentUserId}`;
    let savedSid = '';
    try {
      savedSid = localStorage.getItem(storageKey) || '';
    } catch {
      savedSid = '';
    }

    if (!savedSid) {
      const freshSid = generateSessionId();
      persistActiveSessionId(freshSid, currentUserId);
      restoredForUserRef.current = currentUserId;
      return;
    }

    persistActiveSessionId(savedSid, currentUserId);
    const fetchController = new AbortController();

    void (async () => {
      try {
        const res = await fetch(`/api/chat/history/${encodeURIComponent(savedSid)}`, {
          credentials: 'same-origin',
          signal: fetchController.signal,
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        });

        if (fetchController.signal.aborted) return;

        // If deleted or expired (410) or unauthorized (401/403), reset stale local pointer cleanly
        if (res.status === 410 || res.status === 403 || res.status === 404) {
          const freshSid = generateSessionId();
          persistActiveSessionId(freshSid, currentUserId);
          setMessages([createWelcomeMessage()]);
          restoredForUserRef.current = currentUserId;
          return;
        }

        // Transient auth/network error: keep restoredForUserRef unset so token refresh retries
        if (!res.ok) {
          return;
        }

        const historyItems = (await res.json()) as Array<{
          role: 'user' | 'assistant';
          content: string;
          sources?: ChatSourceCitation[];
          timestamp?: string;
        }>;
        if (fetchController.signal.aborted) return;

        if (Array.isArray(historyItems) && historyItems.length > 0) {
          setMessages([
            createWelcomeMessage(),
            ...historyItems.map((item, idx) => ({
              id: `restored-${idx}-${Date.now()}`,
              role: item.role,
              content: item.content,
              sources: Array.isArray(item.sources) ? item.sources : [],
              timestamp: item.timestamp
                ? new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : '',
            })),
          ]);
        }
        restoredForUserRef.current = currentUserId;
      } catch {
        // Leave restoredForUserRef unset if aborted/network failure so next token refresh can retry cleanly
      }
    })();

    return () => {
      fetchController.abort();
    };
  }, [authLoading, user?.id, session?.access_token, abortActiveRequest, persistActiveSessionId]);

  const fetchSessions = useCallback(
    async (offset = 0, append = false) => {
      setSessionsLoading(true);
      setSessionsError(null);
      try {
        const res = await fetch(`/api/chat/sessions?limit=15&offset=${offset}`, {
          credentials: 'same-origin',
          headers: buildAuthHeaders(false),
        });

        // Anonymous visitor without an HttpOnly session cookie yet receives 401 -> show friendly empty state
        if (res.status === 401 && !user) {
          setSessions([]);
          setTotalSessions(0);
          return;
        }

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
          throw new Error(errBody.error || errBody.detail || 'Unable to load previous conversations.');
        }

        const rows = (await res.json()) as ChatSessionSummary[];
        const headerTotal = Number(res.headers.get('X-Total-Count'));
        const safeRows = Array.isArray(rows) ? rows : [];

        setSessions((prev) => (append ? [...prev, ...safeRows] : safeRows));
        setTotalSessions(Number.isFinite(headerTotal) && headerTotal >= 0 ? headerTotal : safeRows.length);
      } catch (err) {
        setSessionsError(err instanceof Error ? err.message : 'Unable to load previous conversations.');
      } finally {
        setSessionsLoading(false);
      }
    },
    [buildAuthHeaders, user]
  );

  useEffect(() => {
    if (isOpen && viewMode === 'history' && !authLoading) {
      void fetchSessions(0, false);
    }
  }, [isOpen, viewMode, authLoading, fetchSessions]);

  useEffect(() => {
    if (isOpen && viewMode === 'chat') {
      const id = setTimeout(() => inputRef.current?.focus(), 100);
      return () => clearTimeout(id);
    }
  }, [isOpen, viewMode]);

  useEffect(() => {
    if (viewMode === 'chat') {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, viewMode]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (viewMode !== 'chat') {
          setViewMode('chat');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, viewMode, onClose]);

  const handleStartNewChat = () => {
    abortActiveRequest();
    const nextSid = generateSessionId();
    persistActiveSessionId(nextSid);
    setMessages([createWelcomeMessage()]);
    setFeedbackNotice(null);
    setConfirmDeleteId(null);
    setViewMode('chat');
  };

  const handleSwitchConversation = async (targetSid: string) => {
    if (!targetSid || switchingSessionId) return;
    abortActiveRequest();
    setSwitchingSessionId(targetSid);
    setSessionsError(null);
    try {
      const res = await fetch(`/api/chat/history/${encodeURIComponent(targetSid)}`, {
        credentials: 'same-origin',
        headers: buildAuthHeaders(false),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
        throw new Error(errBody.error || errBody.detail || 'Unable to load that conversation.');
      }
      const items = (await res.json()) as Array<{
        role: 'user' | 'assistant';
        content: string;
        sources?: ChatSourceCitation[];
        timestamp?: string;
      }>;
      persistActiveSessionId(targetSid);
      setMessages([
        createWelcomeMessage(),
        ...(Array.isArray(items)
          ? items.map((item, idx) => ({
              id: `switched-${idx}-${Date.now()}`,
              role: item.role,
              content: item.content,
              sources: Array.isArray(item.sources) ? item.sources : [],
              timestamp: item.timestamp
                ? new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : '',
            }))
          : []),
      ]);
      setFeedbackNotice(null);
      setViewMode('chat');
    } catch (err) {
      setSessionsError(err instanceof Error ? err.message : 'Unable to switch conversation.');
    } finally {
      setSwitchingSessionId(null);
    }
  };

  const handleDeleteConversation = async (targetSid: string) => {
    if (!targetSid || deletingSessionId) return;
    if (targetSid === sessionIdRef.current) {
      abortActiveRequest();
    }
    setDeletingSessionId(targetSid);
    setSessionsError(null);
    try {
      const res = await fetch(`/api/chat/history/${encodeURIComponent(targetSid)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildAuthHeaders(false),
      });
      if (!res.ok && res.status !== 204 && res.status !== 410) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
        throw new Error(errBody.error || errBody.detail || 'Unable to delete conversation.');
      }

      setSessions((prev) => prev.filter((s) => s.session_id !== targetSid));
      setTotalSessions((prev) => Math.max(0, prev - 1));
      setConfirmDeleteId(null);

      if (targetSid === sessionIdRef.current) {
        const nextSid = generateSessionId();
        persistActiveSessionId(nextSid);
        setMessages([createWelcomeMessage()]);
      }
    } catch (err) {
      setSessionsError(err instanceof Error ? err.message : 'Unable to delete conversation.');
    } finally {
      setDeletingSessionId(null);
    }
  };

  const sendMessage = useCallback(
    async (questionText: string, options?: { skipAddingUserBubble?: boolean }) => {
      const trimmed = questionText.trim();
      if (!trimmed || inFlightRef.current) return;

      let activeRequestSid = sessionIdRef.current;
      inFlightRef.current = true;
      setLoading(true);
      setFeedbackNotice(null);

      if (!options?.skipAddingUserBubble) {
        const userMsg: ChatMessage = {
          id: `user-${Date.now()}`,
          role: 'user',
          content: trimmed,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, userMsg]);
        setInput('');
      } else {
        setMessages((prev) => prev.filter((m) => !m.isError));
      }

      const historyPayload = messages
        .filter((m) => m.id !== 'welcome' && !m.isError)
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const assistantMsgId = `assistant-${Date.now()}`;
      let streamedText = '';
      let streamedSources: ChatSourceCitation[] = [];
      let bubbleInserted = false;

      const ensureAssistantBubble = (content: string) => {
        if (controller.signal.aborted || sessionIdRef.current !== activeRequestSid) return;
        if (!bubbleInserted) {
          bubbleInserted = true;
          setStreamingId(assistantMsgId);
          setMessages((prev) => [
            ...prev,
            {
              id: assistantMsgId,
              role: 'assistant',
              content,
              sources: streamedSources,
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content, sources: streamedSources } : m
            )
          );
        }
      };

      const processSseFrame = (frame: string) => {
        const dataLines = frame
          .split('\n')
          .filter((l) => l.startsWith('data: '))
          .map((l) => l.slice(6));
        for (const rawPayload of dataLines) {
          if (!rawPayload || rawPayload === '[DONE]') continue;

          if (!rawPayload.trimStart().startsWith('{')) {
            streamedText += rawPayload;
            ensureAssistantBubble(streamedText);
            continue;
          }

          const evt = JSON.parse(rawPayload) as {
            type?: string;
            session_id?: string;
            sources?: ChatSourceCitation[];
            text?: string;
            message?: string;
            partial?: boolean;
          };

          if (evt.type === 'meta' && evt.session_id) {
            activeRequestSid = evt.session_id;
            persistActiveSessionId(evt.session_id);
          } else if (evt.type === 'sources' && Array.isArray(evt.sources)) {
            streamedSources = evt.sources;
            if (bubbleInserted) {
              ensureAssistantBubble(streamedText);
            }
          } else if (evt.type === 'token' && typeof evt.text === 'string') {
            streamedText += evt.text;
            ensureAssistantBubble(streamedText);
          } else if (evt.type === 'error') {
            throw new Error(evt.message || 'Streaming response interrupted before completion.');
          }
        }
      };

      try {
        const response = await fetch('/api/chat/stream', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            ...buildAuthHeaders(true),
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
          body: JSON.stringify({
            message: trimmed,
            session_id: activeRequestSid,
            conversation_history: historyPayload,
            top_k: 4,
            preferred_language: selectedLanguage,
            stream: true,
          }),
        });

        if (response.status === 429) {
          throw new Error('You have sent too many messages in a short time. Please wait a minute and try again.');
        }

        // Only attempt non-streaming fallback before streaming has begun (and never on auth/rate-limit/deleted errors)
        const nonFallbackStatuses = new Set([400, 401, 403, 410, 422, 429]);
        if ((!response.ok || !response.body) && nonFallbackStatuses.has(response.status)) {
          const errJson = (await response.json().catch(() => ({}))) as { error?: string; detail?: string };
          throw new Error(errJson.error || errJson.detail || 'Unable to process this conversation.');
        }

        if (!response.ok || !response.body) {
          const fallbackRes = await fetch('/api/chat', {
            method: 'POST',
            credentials: 'same-origin',
            headers: buildAuthHeaders(true),
            signal: controller.signal,
            body: JSON.stringify({
              message: trimmed,
              session_id: activeRequestSid,
              conversation_history: historyPayload,
              top_k: 4,
              preferred_language: selectedLanguage,
            }),
          });

          const data = (await fallbackRes.json().catch(() => ({}))) as {
            message?: string;
            reply?: string;
            sources?: ChatSourceCitation[];
            session_id?: string;
            error?: string;
            detail?: string;
          };

          if (data.session_id) {
            activeRequestSid = data.session_id;
            persistActiveSessionId(data.session_id);
          }

          const finalReply = data.message || data.reply;
          if (!fallbackRes.ok || !finalReply) {
            throw new Error(data.error || data.detail || 'Unable to generate a hotel information response.');
          }

          streamedSources = data.sources ?? [];
          ensureAssistantBubble(finalReply);
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (value) {
            buffer += decoder.decode(value, { stream: !done });
          }
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            processSseFrame(frame);
          }
          if (done) {
            if (buffer.trim()) {
              processSseFrame(buffer);
            }
            break;
          }
        }

        if (!bubbleInserted && !streamedText) {
          throw new Error('The assistant returned an empty response. Please try again.');
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          if (bubbleInserted && streamedText) {
            ensureAssistantBubble(`${streamedText}\n\n*(Stopped by guest)*`);
          }
          return;
        }

        const errorMessage =
          err instanceof Error
            ? err.message
            : 'Unable to reach the hotel information assistant right now. Please try again.';

        setMessages((prev) => [
          ...prev,
          {
            id: `error-${Date.now()}`,
            role: 'assistant',
            content: errorMessage,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isError: true,
            retryPrompt: trimmed,
          },
        ]);
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          inFlightRef.current = false;
          setLoading(false);
          setStreamingId(null);
        }
      }
    },
    [buildAuthHeaders, messages, persistActiveSessionId, selectedLanguage]
  );

  // Suggested prompt queue handler: waits cleanly until auth is ready and no request is in flight
  useEffect(() => {
    if (!queuedPrompt) {
      dispatchedQueuedRef.current = null;
      return;
    }
    if (!isOpen || authLoading || loading || inFlightRef.current) {
      return;
    }
    if (dispatchedQueuedRef.current === queuedPrompt) {
      return;
    }
    dispatchedQueuedRef.current = queuedPrompt;
    const promptToSend = queuedPrompt;
    setViewMode('chat');
    onConsumeQueuedPrompt();
    void sendMessage(promptToSend);
  }, [isOpen, queuedPrompt, authLoading, loading, onConsumeQueuedPrompt, sendMessage]);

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

  const handleCopy = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      setTimeout(() => setCopiedId((curr) => (curr === msgId ? null : curr)), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const handleFeedback = async (msgId: string, rating: 1 | 5) => {
    const existingMsg = messages.find((m) => m.id === msgId);
    if (!existingMsg || existingMsg.feedbackRating === rating || feedbackPendingId === msgId) {
      return;
    }

    setFeedbackPendingId(msgId);
    setFeedbackNotice(null);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders(true),
        body: JSON.stringify({
          session_id: sessionIdRef.current,
          message_id: msgId,
          rating,
          comments: rating === 5 ? 'Helpful response (Thumbs Up)' : 'Needs improvement (Thumbs Down)',
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
        throw new Error(errBody.error || errBody.detail || 'Unable to save feedback right now.');
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, feedbackRating: rating } : m))
      );
      setFeedbackNotice({ msgId, type: 'success', text: 'Feedback recorded. Thank you.' });
    } catch (err) {
      setFeedbackNotice({
        msgId,
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save feedback right now.',
      });
    } finally {
      setFeedbackPendingId(null);
    }
  };

  const handleApplySettings = () => {
    setSelectedLanguage(draftLanguage);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, draftLanguage);
    } catch {
      // ignore storage errors
    }
    setViewMode('chat');
    setMessages((prev) => [
      ...prev,
      {
        id: `lang-${Date.now()}`,
        role: 'assistant',
        content: `Response language preference set to **${draftLanguage}**. Knowledge citations remain anchored in our official English hotel documents.`,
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
        ref={drawerRef}
        tabIndex={-1}
        className={`w-full max-w-[100vw] sm:max-w-[92vw] ${
          isExpanded ? 'sm:w-[580px] sm:h-[720px]' : 'sm:w-[440px] sm:h-[600px]'
        } h-[88vh] sm:max-h-[90vh] bg-[#F4F5F0] rounded-t-2xl sm:rounded-2xl border border-gray-300 shadow-2xl flex flex-col overflow-hidden transition-all duration-200`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dark Navy Top Header Bar */}
        <div className="h-11 px-4 bg-[#060D24] flex items-center justify-between text-white shrink-0 select-none">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[#5EEAD4] animate-pulse shrink-0" />
            <span className="text-xs font-medium tracking-wide text-white/95 truncate">
              Grandora Digital Assistant
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'history' ? 'chat' : 'history'))}
              aria-label="Previous conversations"
              aria-expanded={viewMode === 'history'}
              title="Previous conversations"
              className={`transition-colors cursor-pointer p-1.5 rounded ${
                viewMode === 'history' ? 'text-[#5EEAD4] bg-white/10' : 'text-white/80 hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleStartNewChat}
              aria-label="Start new conversation"
              title="New chat"
              className="text-white/80 hover:text-white transition-colors cursor-pointer p-1.5 rounded"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              aria-label={isExpanded ? 'Restore assistant window size' : 'Expand assistant window'}
              title={isExpanded ? 'Restore size' : 'Expand window'}
              className="hidden sm:inline-flex text-white/80 hover:text-white transition-colors cursor-pointer p-1.5 rounded"
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Move className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftLanguage(selectedLanguage);
                setViewMode((v) => (v === 'settings' ? 'chat' : 'settings'));
              }}
              aria-label="Language settings"
              aria-expanded={viewMode === 'settings'}
              title="Language Settings"
              className={`transition-colors cursor-pointer p-1.5 rounded ${
                viewMode === 'settings' ? 'text-[#5EEAD4] bg-white/10' : 'text-white/80 hover:text-white'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Minimize assistant"
              title="Minimize"
              className="text-white/80 hover:text-white transition-colors cursor-pointer p-1.5 rounded"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Settings View OR Previous Conversations View OR Chat View */}
        {viewMode === 'settings' ? (
          <div className="flex-1 bg-white p-5 flex flex-col justify-between overflow-y-auto">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 text-[#060D24]">
                  <Languages className="w-5 h-5 text-[#060D24]" />
                  <h3 className="font-bold text-base text-[#060D24]">Choose Assistant Language</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setViewMode('chat')}
                  aria-label="Back to chat"
                  className="text-xs text-[#1F3A5F] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              </div>

              <div className="mt-4">
                <label htmlFor="grandora-language-select" className="block text-xs font-medium text-[#4A5260] mb-1.5">
                  Preferred Response Language
                </label>
                <div className="relative inline-block w-full sm:w-56">
                  <select
                    id="grandora-language-select"
                    aria-label="Assistant language"
                    value={draftLanguage}
                    onChange={(e) => setDraftLanguage(e.target.value)}
                    className="w-full appearance-none bg-white border border-gray-300 rounded-md px-3 py-2 text-sm text-[#060D24] shadow-xs cursor-pointer focus:outline-none focus:border-[#060D24]"
                  >
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <option key={lang.value} value={lang.value}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-gray-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div className="mt-6 rounded-lg border border-gray-200 bg-[#F9FAFB] p-3.5">
                <p className="text-xs font-semibold text-[#060D24]">Knowledge Base Indexing Note</p>
                <p className="mt-1 text-xs text-[#4A5260] leading-relaxed">
                  Verified hotel documents are currently indexed in English. English queries yield the highest
                  retrieval accuracy and exact source citations; selecting Hindi, Odia, Bengali, or Telugu instructs
                  the AI concierge to present verified answers in that language.
                </p>
              </div>
            </div>

            <div className="pt-6 pb-2 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#4A5260] leading-relaxed">
                Applies to subsequent streaming and standard concierge responses.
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
        ) : viewMode === 'history' ? (
          <div className="flex-1 bg-white flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between gap-2 bg-[#F9FAFB] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setViewMode('chat')}
                  aria-label="Back to chat"
                  className="p-1 rounded text-[#060D24] hover:bg-gray-200 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#060D24] truncate">Previous Conversations</h3>
                  <p className="text-[11px] text-[#4A5260] truncate">
                    {user
                      ? 'Saved to your authenticated guest account'
                      : 'Active browser sessions secured by HttpOnly cookie'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleStartNewChat}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#060D24] text-white text-xs font-medium hover:bg-[#152042] cursor-pointer shrink-0"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>New Chat</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {sessionsLoading && sessions.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center text-xs text-[#4A5260] gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-[#060D24]" />
                  <span>Loading your conversations...</span>
                </div>
              ) : sessionsError ? (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-[#1B1F27] space-y-2">
                  <p className="font-semibold text-amber-800">{sessionsError}</p>
                  <button
                    type="button"
                    onClick={() => void fetchSessions(0, false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#1F3A5F] text-white text-[11px] font-medium cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                </div>
              ) : sessions.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#060D24]">No saved conversations yet</p>
                  <p className="text-xs text-[#4A5260] leading-relaxed">
                    Start asking about Grandora rooms, dining, or hotel policies and your active conversations will
                    appear here.
                  </p>
                </div>
              ) : (
                <>
                  {sessions.map((item) => {
                    const isActive = item.session_id === sessionId;
                    const isConfirming = confirmDeleteId === item.session_id;
                    const isDeleting = deletingSessionId === item.session_id;
                    const isSwitching = switchingSessionId === item.session_id;

                    return (
                      <div
                        key={item.session_id}
                        className={`rounded-xl border p-3 transition-colors ${
                          isActive
                            ? 'border-[#0D9488] bg-[#F0FDFA]'
                            : 'border-gray-200 bg-white hover:border-gray-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            disabled={Boolean(switchingSessionId)}
                            onClick={() => void handleSwitchConversation(item.session_id)}
                            className="flex-1 text-left min-w-0 cursor-pointer disabled:opacity-60"
                          >
                            <div className="flex items-center gap-2">
                              <p className="text-xs font-semibold text-[#060D24] truncate">{item.title}</p>
                              {isActive && (
                                <span className="px-1.5 py-0.5 rounded bg-[#060D24] text-[#5EEAD4] text-[10px] font-medium shrink-0">
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-[11px] text-[#4A5260]">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>{formatShortTimestamp(item.last_active_at)}</span>
                              <span>·</span>
                              <span>{item.message_count} msgs</span>
                              {isSwitching && <Loader2 className="w-3 h-3 animate-spin text-[#060D24]" />}
                            </div>
                          </button>

                          {!isConfirming ? (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.session_id)}
                              aria-label={`Delete conversation ${item.title}`}
                              title="Delete conversation"
                              className="p-1.5 rounded text-gray-500 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => void handleDeleteConversation(item.session_id)}
                                aria-label="Confirm delete conversation"
                                className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-medium hover:bg-red-700 cursor-pointer disabled:opacity-50"
                              >
                                {isDeleting ? '...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                aria-label="Cancel delete conversation"
                                className="px-2 py-1 rounded bg-gray-200 text-gray-700 text-[10px] font-medium hover:bg-gray-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {sessions.length < totalSessions && (
                    <div className="pt-2 flex justify-center">
                      <button
                        type="button"
                        disabled={sessionsLoading}
                        onClick={() => void fetchSessions(sessions.length, true)}
                        className="px-4 py-1.5 rounded-md border border-gray-300 bg-white text-xs font-medium text-[#060D24] hover:bg-gray-50 cursor-pointer disabled:opacity-50"
                      >
                        {sessionsLoading ? 'Loading...' : `Load More (${totalSessions - sessions.length} remaining)`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Chat Feed */}
            <div aria-live="polite" className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl bg-[#1E293B] text-white px-4 py-2.5 text-sm shadow-xs">
                        <p className="leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                        {msg.timestamp && (
                          <p className="mt-1 text-[10px] text-white/60 text-right tabular-nums">
                            {msg.timestamp}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                }

                if (msg.isError) {
                  return (
                    <div key={msg.id} className="flex justify-start">
                      <div className="max-w-[92%] rounded-xl bg-[#FFF7E6] border border-[#E3B35A] px-3.5 py-2.5 text-xs text-[#1B1F27]">
                        <div className="flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                          <div className="flex-1">
                            <p className="font-semibold text-[#B45309]">Assistant Notice</p>
                            <p className="mt-0.5 text-[#4A5260]">{msg.content}</p>
                            {msg.retryPrompt && (
                              <button
                                type="button"
                                onClick={() =>
                                  void sendMessage(msg.retryPrompt!, { skipAddingUserBubble: true })
                                }
                                className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1F3A5F] text-white text-[11px] font-medium hover:bg-[#2A4B78] transition-colors cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>Retry Request</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                const isCurrentlyStreaming = streamingId === msg.id;
                const showActions = msg.id !== 'welcome' && !isCurrentlyStreaming && !msg.id.startsWith('lang-');

                return (
                  <div key={msg.id} className="flex justify-start items-end gap-2.5">
                    <img
                      src="/assets/ai-concierge-robot.png"
                      alt="The Grandora Hotel AI Concierge"
                      className="w-8 h-8 rounded-full object-cover shrink-0 border border-teal-300 shadow-xs"
                    />
                    <div className="max-w-[85%] rounded-2xl bg-[#060D24] text-white px-4 py-2.5 shadow-xs">
                      {msg.id === 'welcome' ? (
                        <p className="text-sm font-medium leading-relaxed">{msg.content}</p>
                      ) : (
                        <SafeMarkdownReply text={msg.content} isStreaming={isCurrentlyStreaming} />
                      )}

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-white/20 flex items-start gap-1.5 text-[10px] text-white/75">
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

                      <div className="mt-2 flex items-center justify-between gap-3">
                        {showActions ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleCopy(msg.id, msg.content)}
                              aria-label="Copy response"
                              title="Copy response"
                              className="p-1.5 rounded text-white/75 hover:text-[#5EEAD4] hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-[#5EEAD4]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleFeedback(msg.id, 5)}
                              disabled={feedbackPendingId === msg.id}
                              aria-pressed={msg.feedbackRating === 5}
                              aria-label="Helpful response"
                              title="Thumbs up"
                              className={`p-1.5 rounded transition-colors cursor-pointer ${
                                msg.feedbackRating === 5
                                  ? 'text-[#5EEAD4] bg-white/15'
                                  : 'text-white/75 hover:text-[#5EEAD4] hover:bg-white/10'
                              }`}
                            >
                              <ThumbsUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleFeedback(msg.id, 1)}
                              disabled={feedbackPendingId === msg.id}
                              aria-pressed={msg.feedbackRating === 1}
                              aria-label="Needs improvement"
                              title="Thumbs down"
                              className={`p-1.5 rounded transition-colors cursor-pointer ${
                                msg.feedbackRating === 1
                                  ? 'text-amber-300 bg-white/15'
                                  : 'text-white/75 hover:text-amber-300 hover:bg-white/10'
                              }`}
                            >
                              <ThumbsDown className="w-3.5 h-3.5" />
                            </button>
                            {feedbackNotice?.msgId === msg.id && (
                              <span
                                className={`text-[10px] ${
                                  feedbackNotice.type === 'error' ? 'text-amber-300' : 'text-[#5EEAD4]'
                                }`}
                              >
                                {feedbackNotice.text}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span />
                        )}
                        {msg.timestamp && (
                          <span className="text-[10px] text-white/70 tabular-nums">{msg.timestamp}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {loading && !streamingId && (
                <div className="flex justify-start items-end gap-2.5">
                  <img
                    src="/assets/ai-concierge-robot.png"
                    alt="The Grandora Hotel AI Concierge"
                    className="w-8 h-8 rounded-full object-cover shrink-0 border border-teal-300 shadow-xs"
                  />
                  <div className="rounded-2xl bg-[#060D24] text-white px-4 py-2.5 inline-flex items-center gap-2 text-xs">
                    <Loader2 className="w-3.5 h-3.5 text-[#5EEAD4] animate-spin" />
                    <span>Consulting hotel records...</span>
                  </div>
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>

            {/* Bottom Input Row */}
            <form
              onSubmit={handleSubmit}
              className="px-3 py-2.5 bg-white border-t border-gray-300 flex items-center gap-2 shrink-0 focus-within:border-[#0D9488] focus-within:ring-2 focus-within:ring-[#0D9488]/20"
            >
              <input
                ref={inputRef}
                type="text"
                maxLength={1000}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                aria-label="Ask the Grandora Digital Assistant"
                placeholder={
                  selectedLanguage === 'English'
                    ? 'Ask about rooms, rates, dining, or policies...'
                    : `Ask your question (Reply: ${selectedLanguage})...`
                }
                className="flex-1 bg-transparent px-2 py-1.5 text-sm text-[#1B1F27] placeholder:text-gray-500 focus:outline-none"
              />

              {loading ? (
                <button
                  type="button"
                  onClick={abortActiveRequest}
                  aria-label="Stop generating"
                  title="Stop generating"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors cursor-pointer shrink-0"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  aria-label="Send message"
                  className="p-1.5 text-[#060D24] hover:text-[#1E3A8A] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                >
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6 transform rotate-45">
                    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                  </svg>
                </button>
              )}

              <button
                type="button"
                onClick={handleStartNewChat}
                aria-label="New conversation"
                title="New chat"
                className="w-8 h-8 rounded-md bg-[#060D24] hover:bg-[#152042] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <MessageSquarePlus className="w-4 h-4 stroke-[2.2]" />
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
