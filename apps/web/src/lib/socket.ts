import { io, type Socket } from 'socket.io-client';
import { getAccessToken } from './api';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (socket) return socket;
  const url = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
  socket = io(url, {
    transports: ['websocket'],
    auth: { token: getAccessToken() },
    autoConnect: true,
  });
  return socket;
}

export function refreshSocketAuth(): void {
  if (socket) {
    socket.auth = { token: getAccessToken() };
    socket.disconnect().connect();
  }
}
