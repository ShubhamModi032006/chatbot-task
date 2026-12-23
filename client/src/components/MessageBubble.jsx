import { useState } from 'react';
import Markdown from 'react-markdown';
import PendingActionCard from './PendingActionCard.jsx';

function ImageCard({ img }) {
  const [src, setSrc] = useState(img.thumbnailUrl || img.imageUrl);
  const [broken, setBroken] = useState(false);

  function handleError() {
    if (src !== img.imageUrl && img.imageUrl) {
      setSrc(img.imageUrl);
    } else {
      setBroken(true);
    }
  }

  return (
    <a
      href={img.sourceUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="group block overflow-hidden rounded-sm border border-black bg-white transition hover:bg-neutral-100"
      title={img.title}
    >
      {broken || !src ? (
        <div className="flex h-28 items-center justify-center bg-neutral-100 px-2 text-center text-xs text-neutral-500">
          Image unavailable
        </div>
      ) : (
        <img
          src={src}
          alt={img.title || 'Search result'}
          onError={handleError}
          loading="lazy"
          className="h-28 w-full object-cover"
        />
      )}
      <div className="truncate border-t border-black px-2 py-1 text-xs text-black">
        {img.title || 'View source'}
      </div>
    </a>
  );
}

export default function MessageBubble({
  message,
  onActionUpdated,
  onReconnectNeeded,
}) {
  const isUser = message.role === 'user';
  const sources = message.sources || [];
  const images = message.images || [];
  const pendingActions = message.pendingActions || [];

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] rounded-sm border border-black px-4 py-3 text-sm leading-relaxed sm:max-w-[75%] ${
          isUser ? 'bg-black text-white' : 'bg-white text-black'
        }`}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap">{message.content}</p>
        ) : (
          <>
            <div className="space-y-3 leading-relaxed [&_a]:font-medium [&_a]:text-blue-600 [&_a]:underline [&_code]:rounded-sm [&_code]:border [&_code]:border-neutral-300 [&_code]:bg-neutral-100 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs [&_h1]:mt-2 [&_h1]:text-base [&_h1]:font-bold [&_h1]:text-blue-700 [&_h2]:mt-2 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:text-blue-700 [&_h3]:mt-1.5 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-blue-700 [&_li]:leading-relaxed [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-sm [&_pre]:border [&_pre]:border-black [&_pre]:bg-neutral-100 [&_pre]:p-3 [&_pre_code]:border-0 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_strong]:font-bold [&_strong]:text-blue-800 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
              <Markdown>{message.content || '...'}</Markdown>
            </div>

            {pendingActions.length > 0 && (
              <div className="space-y-2">
                {pendingActions.map((action) => (
                  <PendingActionCard
                    key={action._id}
                    action={action}
                    onActionUpdated={onActionUpdated}
                    onReconnectNeeded={onReconnectNeeded}
                  />
                ))}
              </div>
            )}

            {images.length > 0 && (
              <div className="mt-3 border-t border-black pt-3">
                <div className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-600">
                  Images
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {images.map((img, idx) => (
                    <ImageCard key={`${img.sourceUrl}-${idx}`} img={img} />
                  ))}
                </div>
              </div>
            )}

            {sources.length > 0 && (
              <div className="mt-3 border-t border-black pt-3">
                <div className="mb-1.5 text-xs font-bold uppercase tracking-wide text-neutral-600">
                  Sources
                </div>
                <ul className="space-y-1">
                  {sources.map((src, idx) => (
                    <li key={`${src.link}-${idx}`} className="truncate text-xs">
                      <a
                        href={src.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:text-neutral-600"
                      >
                        [{idx + 1}] {src.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
