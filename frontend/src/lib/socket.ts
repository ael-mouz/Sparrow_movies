import { io, type Socket } from 'socket.io-client';
import { api } from './api';

/**
 * Opens the realtime connection for watch rooms. When the API runs on its own origin
 * (VITE_SOCKET_URL, e.g. the web app on Vercel and the API on Render), the session cookie is not
 * sent there, so before each (re)connection the app asks the API for a one-minute token.
 */
export function openRoomSocket(): Socket {
  const remote = import.meta.env.VITE_SOCKET_URL;
  return io(remote || window.location.origin, {
    path: '/api/socket.io',
    transports: ['websocket'],
    withCredentials: !remote,
    auth: remote
      ? (cb) => {
          api<{ token: string }>('/rooms/socket-token').then(
            ({ token }) => cb({ token }),
            () => cb({}),
          );
        }
      : {},
  });
}

export type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export function emit<T = object>(socket: Socket, event: string, payload: unknown): Promise<Ack<T>> {
  return (socket.timeout(8000).emitWithAck(event, payload) as Promise<Ack<T>>).catch(() => ({ ok: false as const, error: 'timeout' }));
}
