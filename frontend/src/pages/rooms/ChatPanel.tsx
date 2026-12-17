import { SendHorizontal } from 'lucide-react';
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
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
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
    <div className="flex min-h-0 flex-1 flex-col">
      <ol ref={list} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4" aria-live="polite" aria-label={t('rooms.chat')}>
        {messages.length === 0 && <li className="m-auto text-sm text-haze">{t('rooms.noMessages')}</li>}
        {messages.map((m, i) => {
          const mine = m.user.id === meId;
          const grouped = messages[i - 1]?.user.id === m.user.id;
          return (
            <li key={m.id} className={`flex gap-2.5 ${mine ? 'flex-row-reverse' : ''} ${grouped ? '-mt-2.5' : ''}`}>
              <span className={grouped ? 'invisible' : ''}>
                <Avatar url={m.user.avatarUrl} name={m.user.username} size={28} />
              </span>
              <div className={`flex min-w-0 max-w-[80%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
                {!grouped && (
                  <p className="mb-1 text-xs text-haze">
                    <span className="font-semibold text-paper/80">{mine ? t('rooms.you') : m.user.username}</span>{' '}
                    {new Date(m.createdAt).toLocaleTimeString(i18n.resolvedLanguage, { hour: '2-digit', minute: '2-digit' })}
                  </p>
                )}
                <p className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm leading-snug ${mine ? 'rounded-tr-md bg-lamp text-night' : 'rounded-tl-md bg-plum'}`}>{m.body}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <form onSubmit={(e) => void send(e)} className="flex gap-2 border-t border-line p-3">
        <label htmlFor="chat-input" className="sr-only">{t('rooms.chatPlaceholder')}</label>
        <input
          id="chat-input"
          value={draft}
          maxLength={MAX}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('rooms.chatPlaceholder')}
          disabled={!socket}
          autoComplete="off"
          className="field h-10 flex-1 rounded-full"
        />
        <button type="submit" disabled={!socket || !draft.trim()} aria-label={t('rooms.send')} className="btn btn-lamp size-10 px-0">
          <SendHorizontal className="size-4" />
        </button>
      </form>
      {error && <p className="px-4 pb-2 text-xs text-[#ff9db6]">{error}</p>}
    </div>
  );
}
