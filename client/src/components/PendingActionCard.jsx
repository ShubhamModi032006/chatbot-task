import { useState } from 'react';

export default function PendingActionCard({
  action,
  onActionUpdated,
  onReconnectNeeded,
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(action.title);
  const [date, setDate] = useState(action.date);
  const [startTime, setStartTime] = useState(action.startTime);
  const [durationMinutes, setDurationMinutes] = useState(action.durationMinutes);
  const [description, setDescription] = useState(action.description || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleConfirm() {
    if (busy || action.status !== 'pending') return;
    setBusy(true);
    setError('');

    try {
      const res = await fetch(`/api/calendar/pending/${action._id}/confirm`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.needsReconnect) onReconnectNeeded?.();
        throw new Error(data.error || 'Could not confirm event');
      }
      onActionUpdated?.(data.action);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');

    try {
      const res = await fetch(`/api/calendar/pending/${action._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          title,
          date,
          startTime,
          durationMinutes: Number(durationMinutes),
          description,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update details');
      onActionUpdated?.(data.action);
      setEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    if (busy || action.status !== 'pending') return;
    setBusy(true);
    setError('');

    try {
      const res = await fetch(`/api/calendar/pending/${action._id}/cancel`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not cancel event');
      onActionUpdated?.(data.action);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const label =
    action.actionType === 'update_event'
      ? 'Update Calendar Event'
      : 'Create Calendar Event';

  return (
    <div className="mt-3 rounded-sm border border-black bg-neutral-50 p-3 text-black">
      <div className="flex items-center justify-between gap-2 border-b border-black pb-2">
        <span className="text-xs font-bold uppercase tracking-wide text-blue-700">
          {label}
        </span>
        <span className="rounded-sm border border-black bg-white px-2 py-0.5 text-[11px] font-medium uppercase">
          {action.status}
        </span>
      </div>

      {error && (
        <div className="mt-2 rounded-sm border border-black bg-white px-2.5 py-1.5 text-xs text-black">
          {error}
        </div>
      )}

      {editing ? (
        <form onSubmit={handleSaveEdit} className="mt-3 space-y-2.5 text-xs">
          <div>
            <label className="block font-medium">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-0.5 w-full rounded-sm border border-black bg-white px-2 py-1.5"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-medium">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-0.5 w-full rounded-sm border border-black bg-white px-2 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium">Time</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-0.5 w-full rounded-sm border border-black bg-white px-2 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium">Minutes</label>
              <input
                type="number"
                min={5}
                max={1440}
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="mt-0.5 w-full rounded-sm border border-black bg-white px-2 py-1.5"
              />
            </div>
          </div>
          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="rounded-sm border border-black bg-black px-3 py-1 font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-sm border border-black bg-white px-3 py-1 font-medium text-black hover:bg-neutral-200"
            >
              Cancel Edit
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-2.5 space-y-1 text-xs">
          <div className="text-sm font-bold">{action.title}</div>
          <div>
            <span className="font-medium">Date:</span> {action.date}
          </div>
          <div>
            <span className="font-medium">Time:</span> {action.startTime} (
            {action.timezone})
          </div>
          <div>
            <span className="font-medium">Duration:</span>{' '}
            {action.durationMinutes} min
          </div>
          {action.description && (
            <div className="text-neutral-700">{action.description}</div>
          )}
        </div>
      )}

      {action.status === 'pending' && !editing && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className="rounded-sm border border-black bg-black px-3 py-1 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
          >
            {busy ? 'Saving...' : 'Confirm'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing(true)}
            className="rounded-sm border border-black bg-white px-3 py-1 text-xs font-medium text-black hover:bg-neutral-200 disabled:opacity-50"
          >
            Edit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleCancel}
            className="rounded-sm border border-black bg-white px-3 py-1 text-xs font-medium text-black hover:bg-neutral-200 disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      )}

      {action.status === 'confirmed' && action.googleEventLink && (
        <div className="mt-2 text-xs">
          <a
            href={action.googleEventLink}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-blue-600 underline"
          >
            Open in Google Calendar
          </a>
        </div>
      )}
    </div>
  );
}
