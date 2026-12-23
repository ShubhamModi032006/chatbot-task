import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import Sidebar from '../components/Sidebar.jsx';
import MessageBubble from '../components/MessageBubble.jsx';

export default function ChatPage() {
  const { user, logout } = useAuth();

  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');

  const [loadingChats, setLoadingChats] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [memoryNote, setMemoryNote] = useState('');
  const [calendarStatus, setCalendarStatus] = useState({
    connected: false,
    needsReconnect: false,
    timezone: 'UTC',
  });
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const abortControllerRef = useRef(null);
  const bottomRef = useRef(null);
  const skipNextFetchRef = useRef(false);

  // Auto-scroll to newest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  // Load user's chats on mount
  useEffect(() => {
    async function fetchChats() {
      setLoadingChats(true);
      try {
        const res = await fetch('/api/chats', { credentials: 'include' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load chats');
        setChats(data.chats);
        if (data.chats.length > 0) {
          setActiveChatId(data.chats[0]._id);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingChats(false);
      }
    }

    fetchChats();
  }, []);

  // Load calendar status, sync browser timezone, and handle OAuth redirect query
  useEffect(() => {
    async function initCalendar() {
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (tz) {
          await fetch('/api/calendar/timezone', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ timezone: tz }),
          });
        }

        const res = await fetch('/api/calendar/status', {
          credentials: 'include',
        });
        if (res.ok) {
          const data = await res.json();
          setCalendarStatus(data);
        }
      } catch {
        // Non-fatal
      }
    }

    initCalendar();

    const params = new URLSearchParams(window.location.search);
    const calParam = params.get('calendar');
    if (calParam) {
      if (calParam === 'denied' || calParam === 'error' || calParam === 'invalid_state') {
        setError('Could not connect Google Calendar. Please try again.');
      }
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // Load messages whenever activeChatId changes (unless we just created it mid-send)
  useEffect(() => {
    if (!activeChatId) {
      setMessages([]);
      return;
    }

    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    let cancelled = false;

    async function fetchMessages() {
      setLoadingMessages(true);
      setError('');
      try {
        const res = await fetch(`/api/chats/${activeChatId}/messages`, {
          credentials: 'include',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load messages');
        if (!cancelled) {
          setMessages(data.messages);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoadingMessages(false);
      }
    }

    fetchMessages();

    return () => {
      cancelled = true;
    };
  }, [activeChatId]);

  function handleNewChat() {
    if (isStreaming) return;
    setError('');
    setMemoryNote('');
    setActiveChatId(null);
    setMessages([]);
  }

  async function handleDeleteChat(chatId) {
    if (isStreaming && chatId === activeChatId) {
      abortControllerRef.current?.abort();
    }
    setError('');
    try {
      const res = await fetch(`/api/chats/${chatId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete chat');

      setChats((prev) => {
        const remaining = prev.filter((c) => c._id !== chatId);
        if (chatId === activeChatId) {
          setActiveChatId(remaining[0]?._id || null);
        }
        return remaining;
      });
    } catch (err) {
      setError(err.message);
    }
  }

  function handleStop() {
    abortControllerRef.current?.abort();
  }

  async function handleConnectCalendar() {
    setError('');
    try {
      const res = await fetch('/api/calendar/connect', {
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start Google OAuth');
      window.location.href = data.url;
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDisconnectCalendar() {
    setError('');
    try {
      const res = await fetch('/api/calendar/disconnect', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not disconnect');
      setCalendarStatus((prev) => ({
        ...prev,
        connected: false,
        needsReconnect: false,
      }));
    } catch (err) {
      setError(err.message);
    }
  }

  function handleActionUpdated(updatedAction) {
    setMessages((prev) =>
      prev.map((msg) => ({
        ...msg,
        pendingActions: (msg.pendingActions || []).map((a) =>
          a._id === updatedAction._id ? updatedAction : a
        ),
      }))
    );
  }

  async function handleSend(e) {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;

    setError('');
    setMemoryNote('');
    setStatusMessage('');
    setInput('');

    const targetChatId = activeChatId || 'new';
    let resolvedChatId = activeChatId;

    const tempUserId = `user-${Date.now()}`;
    const tempAssistantId = `assistant-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      { _id: tempUserId, role: 'user', content: trimmed },
      { _id: tempAssistantId, role: 'assistant', content: '' },
    ]);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsStreaming(true);

    try {
      const response = await fetch(`/api/chats/${targetChatId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: controller.signal,
        body: JSON.stringify({ content: trimmed }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to send message');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        // Decode chunk and keep any partial line in buffer until the next chunk arrives
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine.startsWith('data:')) continue;

          const jsonText = trimmedLine.slice(5).trim();
          if (!jsonText) continue;

          const event = JSON.parse(jsonText);

          if (event.type === 'meta') {
            if (event.isNew && event.chatId) {
              resolvedChatId = event.chatId;
              skipNextFetchRef.current = true;
              setChats((prev) => [
                { _id: event.chatId, title: event.title || 'New chat' },
                ...prev,
              ]);
              setActiveChatId(event.chatId);
            } else if (event.title && resolvedChatId) {
              setChats((prev) =>
                prev.map((c) =>
                  c._id === resolvedChatId ? { ...c, title: event.title } : c
                )
              );
            }
          } else if (event.type === 'delta') {
            setMessages((prev) =>
              prev.map((msg) =>
                msg._id === tempAssistantId
                  ? { ...msg, content: msg.content + event.content }
                  : msg
              )
            );
          } else if (event.type === 'debug' && event.message) {
            console.log(event.message);
          } else if (event.type === 'status') {
            setStatusMessage(event.message || '');
          } else if (event.type === 'sources') {
            setMessages((prev) =>
              prev.map((msg) =>
                msg._id === tempAssistantId
                  ? {
                      ...msg,
                      sources: [...(msg.sources || []), ...(event.sources || [])],
                    }
                  : msg
              )
            );
          } else if (event.type === 'images') {
            setMessages((prev) =>
              prev.map((msg) =>
                msg._id === tempAssistantId
                  ? {
                      ...msg,
                      images: [...(msg.images || []), ...(event.images || [])],
                    }
                  : msg
              )
            );
          } else if (event.type === 'pending_action' && event.action) {
            setMessages((prev) =>
              prev.map((msg) =>
                msg._id === tempAssistantId
                  ? {
                      ...msg,
                      pendingActions: [
                        ...(msg.pendingActions || []),
                        event.action,
                      ],
                    }
                  : msg
              )
            );
          } else if (event.type === 'calendar_reconnect') {
            setCalendarStatus((prev) => ({
              ...prev,
              connected: false,
              needsReconnect: true,
            }));
          } else if (event.type === 'memory_updated') {
            setMemoryNote(`Memory updated (${event.key}: ${event.value})`);
          } else if (event.type === 'error') {
            setError(event.error || 'Streaming error occurred.');
          }
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'Something went wrong while streaming.');
      }
    } finally {
      setIsStreaming(false);
      setStatusMessage('');
      abortControllerRef.current = null;
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  const activeChat = chats.find((c) => c._id === activeChatId);

  return (
    <div className="flex h-screen bg-white text-black">
      <Sidebar
        chats={chats}
        activeChatId={activeChatId}
        loadingChats={loadingChats}
        user={user}
        calendarStatus={calendarStatus}
        onConnectCalendar={handleConnectCalendar}
        onDisconnectCalendar={handleDisconnectCalendar}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectChat={(id) => {
          if (!isStreaming) setActiveChatId(id);
        }}
        onDeleteChat={handleDeleteChat}
        onLogout={logout}
      />

      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top bar */}
        <header className="flex items-center justify-between border-b border-black bg-white px-4 py-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-sm border border-black px-2.5 py-1 text-xs font-medium text-black md:hidden"
            >
              Chats
            </button>
            <h1 className="truncate text-sm font-bold">
              {activeChat ? activeChat.title : 'New chat'}
            </h1>
          </div>
          <span className="rounded-sm border border-black px-2 py-0.5 text-xs font-medium">
            Phase 5
          </span>
        </header>

        {/* Reconnect calendar banner */}
        {calendarStatus.needsReconnect && (
          <div className="mx-4 mt-3 flex items-center justify-between rounded-sm border border-black bg-neutral-100 px-3.5 py-2 text-xs text-black">
            <span>
              Your Google Calendar access expired or was removed. Reconnect to
              use calendar tools.
            </span>
            <button
              type="button"
              onClick={handleConnectCalendar}
              className="ml-3 rounded-sm border border-black bg-blue-700 px-2.5 py-1 font-medium text-white hover:bg-blue-800"
            >
              Reconnect
            </button>
          </div>
        )}

        {/* Small memory updated note */}
        {memoryNote && (
          <div className="mx-4 mt-3 flex items-center justify-between rounded-sm border border-black bg-neutral-100 px-3 py-1.5 text-xs text-black">
            <span>{memoryNote}</span>
            <button
              type="button"
              onClick={() => setMemoryNote('')}
              className="ml-3 rounded-sm border border-black px-1.5 py-0.5 text-[11px] hover:bg-black hover:text-white"
            >
              OK
            </button>
          </div>
        )}

        {/* Error banner */}
        {error && (
          <div className="mx-4 mt-3 flex items-center justify-between rounded-sm border border-black bg-neutral-100 px-3.5 py-2 text-sm text-black">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError('')}
              className="ml-3 rounded-sm border border-black px-2 py-0.5 text-xs hover:bg-black hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Messages */}
        <main className="flex-1 overflow-y-auto p-4">
          {loadingMessages ? (
            <div className="flex h-full items-center justify-center text-sm text-neutral-500">
              Loading messages...
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <div className="max-w-md rounded-sm border border-black bg-white p-6 text-center">
                <h2 className="text-base font-bold">Start a conversation</h2>
                <p className="mt-1 text-sm text-neutral-600">
                  Type a message below to chat with your AI assistant.
                </p>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-4">
              {messages.map((msg) => (
                <MessageBubble
                  key={msg._id}
                  message={msg}
                  onActionUpdated={handleActionUpdated}
                  onReconnectNeeded={() =>
                    setCalendarStatus((prev) => ({
                      ...prev,
                      connected: false,
                      needsReconnect: true,
                    }))
                  }
                />
              ))}
              {statusMessage && (
                <div className="flex justify-start">
                  <div className="rounded-sm border border-black bg-neutral-100 px-3 py-1.5 text-xs font-medium text-black">
                    {statusMessage}
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          )}
        </main>

        {/* Input bar */}
        <footer className="border-t border-black bg-white p-4">
          <form
            onSubmit={handleSend}
            className="mx-auto flex max-w-3xl items-end gap-2"
          >
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type your message... (Enter to send, Shift+Enter for new line)"
              disabled={isStreaming}
              className="max-h-40 min-h-[42px] flex-1 resize-y rounded-sm border border-black bg-white px-3 py-2 text-sm text-black placeholder-neutral-400 focus:outline-2 focus:outline-black disabled:bg-neutral-100"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={handleStop}
                className="rounded-sm border border-black bg-white px-4 py-2.5 text-sm font-medium text-black transition hover:bg-black hover:text-white"
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="rounded-sm border border-black bg-black px-4 py-2.5 text-sm font-medium text-white transition hover:bg-neutral-800 disabled:opacity-40"
              >
                Send
              </button>
            )}
          </form>
        </footer>
      </div>
    </div>
  );
}
