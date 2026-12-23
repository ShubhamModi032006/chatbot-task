import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function MemoryPage() {
  const { user, logout } = useAuth();

  const [memories, setMemories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [editKey, setEditKey] = useState('');
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function loadMemories() {
      setLoading(true);
      setError('');
      try {
        const res = await fetch('/api/memories', { credentials: 'include' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load memories');
        setMemories(data.memories);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadMemories();
  }, []);

  function startEdit(memory) {
    setEditingId(memory._id);
    setEditKey(memory.key);
    setEditValue(memory.value);
    setError('');
  }

  function cancelEdit() {
    setEditingId(null);
    setEditKey('');
    setEditValue('');
  }

  async function handleSaveEdit(id) {
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/memories/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ key: editKey, value: editValue }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update memory');

      setMemories((prev) =>
        prev.map((m) => (m._id === id ? data.memory : m))
      );
      cancelEdit();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    setError('');
    try {
      const res = await fetch(`/api/memories/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete memory');
      setMemories((prev) => prev.filter((m) => m._id !== id));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      <header className="flex items-center justify-between border-b border-black bg-white px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="rounded-sm border border-black px-2.5 py-1 text-xs font-medium text-black transition hover:bg-black hover:text-white"
          >
            &larr; Back to Chat
          </Link>
          <h1 className="text-base font-bold tracking-tight">Memory</h1>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-neutral-600 sm:inline">
            {user?.name}
          </span>
          <button
            type="button"
            onClick={logout}
            className="rounded-sm border border-black bg-white px-3 py-1 text-xs font-medium text-black transition hover:bg-black hover:text-white"
          >
            Log out
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 p-4 sm:p-6">
        <div className="mb-6 rounded-sm border border-black bg-white p-4">
          <h2 className="text-sm font-bold">What the AI remembers about you</h2>
          <p className="mt-1 text-xs text-neutral-600">
            Lasting facts (like your name, preferences, routine, or goals) are
            saved automatically during chat and included in every conversation.
            Secrets and passwords are never saved.
          </p>
        </div>

        {error && (
          <div className="mb-4 flex items-center justify-between rounded-sm border border-black bg-neutral-100 px-3.5 py-2 text-sm text-black">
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

        {loading ? (
          <p className="text-sm text-neutral-500">Loading memories...</p>
        ) : memories.length === 0 ? (
          <div className="rounded-sm border border-black bg-white p-6 text-center text-sm text-neutral-600">
            No memories saved yet. Tell the chatbot your name or preferences in
            a chat!
          </div>
        ) : (
          <ul className="space-y-3">
            {memories.map((memory) => {
              const isEditing = editingId === memory._id;
              return (
                <li
                  key={memory._id}
                  className="rounded-sm border border-black bg-white p-4"
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-xs font-medium text-neutral-600">
                            Key
                          </label>
                          <input
                            type="text"
                            value={editKey}
                            onChange={(e) => setEditKey(e.target.value)}
                            className="mt-1 w-full rounded-sm border border-black bg-white px-2.5 py-1.5 text-sm text-black focus:outline-2 focus:outline-black"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-neutral-600">
                            Value
                          </label>
                          <input
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            className="mt-1 w-full rounded-sm border border-black bg-white px-2.5 py-1.5 text-sm text-black focus:outline-2 focus:outline-black"
                          />
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleSaveEdit(memory._id)}
                          className="rounded-sm border border-black bg-black px-3 py-1 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                        >
                          {saving ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="rounded-sm border border-black bg-white px-3 py-1 text-xs font-medium text-black hover:bg-neutral-100"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold uppercase tracking-wide text-neutral-500">
                          {memory.key}
                        </div>
                        <div className="mt-1 break-words text-sm text-black">
                          {memory.value}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="button"
                          onClick={() => startEdit(memory)}
                          className="rounded-sm border border-black bg-white px-2.5 py-1 text-xs font-medium text-black hover:bg-black hover:text-white"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(memory._id)}
                          className="rounded-sm border border-black bg-white px-2.5 py-1 text-xs font-medium text-black hover:bg-black hover:text-white"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
