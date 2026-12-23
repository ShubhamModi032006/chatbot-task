import { Link } from 'react-router-dom';

export default function Sidebar({
  chats,
  activeChatId,
  loadingChats,
  user,
  calendarStatus,
  onConnectCalendar,
  onDisconnectCalendar,
  isOpen,
  onClose,
  onNewChat,
  onSelectChat,
  onDeleteChat,
  onLogout,
}) {
  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-20 bg-black/30 md:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-72 flex-col border-r border-black bg-white transition-transform duration-200 md:static md:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-black p-4">
          <span className="text-base font-bold tracking-tight text-black">
            AI Chatbot
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-black px-2 py-0.5 text-xs font-medium text-black md:hidden"
          >
            Close
          </button>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="w-full rounded-sm border border-black bg-black px-3 py-2 text-sm font-medium text-white transition hover:bg-neutral-800"
          >
            + New chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 pb-3">
          {loadingChats ? (
            <p className="px-2 py-4 text-xs text-neutral-500">
              Loading chats...
            </p>
          ) : chats.length === 0 ? (
            <p className="px-2 py-4 text-xs text-neutral-500">
              No chats yet. Click &quot;New chat&quot; or send a message.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {chats.map((chat) => {
                const isActive = chat._id === activeChatId;
                return (
                  <li
                    key={chat._id}
                    className={`flex items-center justify-between rounded-sm border border-black ${
                      isActive
                        ? 'bg-black text-white'
                        : 'bg-white text-black hover:bg-neutral-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectChat(chat._id);
                        onClose();
                      }}
                      className="flex-1 truncate px-3 py-2 text-left text-sm"
                      title={chat.title}
                    >
                      {chat.title}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteChat(chat._id);
                      }}
                      aria-label={`Delete ${chat.title}`}
                      className={`mr-1.5 rounded-sm border px-1.5 py-0.5 text-xs ${
                        isActive
                          ? 'border-white text-white hover:bg-white hover:text-black'
                          : 'border-black text-black hover:bg-black hover:text-white'
                      }`}
                    >
                      Del
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="border-t border-black p-3 space-y-2.5">
          <div>
            {calendarStatus?.needsReconnect ? (
              <button
                type="button"
                onClick={onConnectCalendar}
                className="w-full rounded-sm border border-black bg-blue-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-800"
              >
                Reconnect Calendar
              </button>
            ) : calendarStatus?.connected ? (
              <div className="flex items-center justify-between gap-2 rounded-sm border border-black bg-neutral-50 px-2.5 py-1.5 text-xs">
                <span className="font-medium text-black">Calendar Connected</span>
                <button
                  type="button"
                  onClick={onDisconnectCalendar}
                  className="rounded-sm border border-black bg-white px-2 py-0.5 text-[11px] hover:bg-black hover:text-white"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onConnectCalendar}
                className="w-full rounded-sm border border-black bg-white px-3 py-1.5 text-xs font-medium text-black transition hover:bg-black hover:text-white"
              >
                Connect Calendar
              </button>
            )}
          </div>

          <div className="truncate text-xs text-neutral-600">
            Signed in as <span className="font-medium text-black">{user?.name}</span>
          </div>
          <div className="flex gap-2">
            <Link
              to="/memory"
              onClick={onClose}
              className="flex-1 rounded-sm border border-black bg-white px-3 py-1.5 text-center text-sm font-medium text-black transition hover:bg-black hover:text-white"
            >
              Memory
            </Link>
            <button
              type="button"
              onClick={onLogout}
              className="flex-1 rounded-sm border border-black bg-white px-3 py-1.5 text-sm font-medium text-black transition hover:bg-black hover:text-white"
            >
              Log out
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
