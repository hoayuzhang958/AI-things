import type { AIAction, ConflictInfo, SourceRef } from '../types';

export interface ChatMessage {
  id: string;
  role: 'user' | 'ai';
  content: string;
  time: number;
  simTime: string;
  sources?: SourceRef[];
  intent?: string;
  actions?: AIAction[];
  conflicts?: ConflictInfo[];
  refused?: boolean;
  mode?: 'local' | 'remote';
  note?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

const KEY = 'sp_chat_sessions_v1';

export function loadSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveSessions(list: ChatSession[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function newSession(): ChatSession {
  const now = Date.now();
  return { id: `CHAT-${now.toString(36)}-${Math.floor(Math.random() * 1e4)}`, title: '新对话', createdAt: now, updatedAt: now, messages: [] };
}

export function titleFromQuestion(q: string) {
  const t = q.trim().replace(/\s+/g, ' ');
  return t.length > 18 ? `${t.slice(0, 18)}…` : t || '新对话';
}

export function fmtClock(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
