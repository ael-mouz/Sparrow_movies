import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Socket } from 'socket.io-client';
import { Avatar } from '../../components/Avatar';
import { emit } from '../../lib/socket';
import type { ChatMessage } from '../../lib/types';

const MAX = 500;

export function ChatPanel({ socket, roomId, messages, meId }: { socket: Socket | null; roomId: string; messages: ChatMessage[]; meId: string }) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!socket || !body || body.length > MAX) return;
    const res = await emit(socket, 'chat', { roomId, body });
    if (res.ok) {
      setDraft('');
      setError(null);
    } else setError(res.error);
  };

  return (
    <section className="glass flex h-96 flex-col p-4" aria-labelledby="chat-title">
      <h2 id="chat-title" className="mb-2 font-semibold">{t('rooms.chat')}</h2>
      <ol ref={list} className="flex flex-1 flex-col gap-3 overflow-y-auto pr-1" aria-live="polite">
        {messages.length === 0 && <li className="text-sm text-white/50">{t('rooms.noMessages')}</li>}
        {messages.map((m) => (
          <li key={m.id} className={`flex gap-2 ${m.user.id === meId ? 'flex-row-reverse text-right' : ''}`}>
            <Avatar url={m.user.avatarUrl} name={m.user.username} size={26} />
            <div className="min-w-0">
              <p className="text-[11px] text-white/50">
                {m.user.username} · {new Date(m.createdAt).toLocaleTimeString(i18n.resolvedLanguage, { hour: '2-digit', minute: '2-digit' })}
              </p>
              <p className={`rounded-xl px-3 py-1.5 text-sm break-words whitespace-pre-wrap ${m.user.id === meId ? 'bg-curtain' : 'bg-white/10'}`}>{m.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <form onSubmit={(e) => void send(e)} className="mt-3 flex gap-2">
        <label htmlFor="chat-input" className="sr-only">{t('rooms.chatPlaceholder')}</label>
        <input
          id="chat-input"
          value={draft}
          maxLength={MAX}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('rooms.chatPlaceholder')}
          disabled={!socket}
          className="w-full min-w-0 flex-1 rounded-full border border-white/20 bg-black/30 px-4 py-2 text-sm focus:border-screen focus:outline-none"
        />
        <button type="submit" disabled={!socket || !draft.trim()} className="rounded-full bg-curtain px-4 py-2 text-sm font-medium hover:bg-curtain-light disabled:opacity-50">
          {t('rooms.send')}
        </button>
      </form>
      {error && <p className="mt-1 text-xs text-pink-300">{error}</p>}
    </section>
  );
}
