import { io, Socket } from 'socket.io-client';
import type { SessionData } from '../types';
import { API_BASE_URL } from './api';

const SESSION_KEY = 'drinkz_game_session';
const PLAYER_ID_KEY = 'drinkz_game_player_id';

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(API_BASE_URL || undefined, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      transports: ['websocket', 'polling']
    });
  }
  return socketInstance;
}

export function emitAck<T = unknown>(event: string, payload?: unknown): Promise<T> {
  const socket = getSocket();
  return new Promise((resolve, reject) => {
    socket.emit(event, payload, (res: { ok: boolean; data?: T; error?: string }) => {
      if (!res) {
        reject(new Error('Sem resposta do servidor.'));
        return;
      }
      if (res.ok) {
        resolve(res.data as T);
      } else {
        reject(new Error(res.error || 'Erro desconhecido.'));
      }
    });
  });
}

export function getOrCreatePersistentPlayerId(): string {
  let id = localStorage.getItem(PLAYER_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(PLAYER_ID_KEY, id);
  }
  return id;
}

export function saveSession(session: SessionData): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function loadSession(): SessionData | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SessionData;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}
