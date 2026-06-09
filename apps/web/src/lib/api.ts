import type {
  AuthResponse,
  ChatDto,
  CreateChatRequest,
  CreateTaskRequest,
  FileDto,
  LoginRequest,
  MessageDto,
  RegisterRequest,
  SendMessageRequest,
  TaskDto,
  UploadInitRequest,
  UploadInitResponse,
} from '@horizon/shared-types';

const BASE = `${process.env.NEXT_PUBLIC_API_URL ?? ''}/api/v1`;

let memToken: string | null = null;
let memRefresh: string | null = null;

export function setAccessToken(token: string | null): void {
  memToken = token;
  if (typeof window !== 'undefined') {
    if (token) localStorage.setItem('horizon.token', token);
    else localStorage.removeItem('horizon.token');
  }
}

export function setRefreshToken(token: string | null): void {
  memRefresh = token;
  if (typeof window !== 'undefined') {
    if (token) localStorage.setItem('horizon.refresh', token);
    else localStorage.removeItem('horizon.refresh');
  }
}

export function getAccessToken(): string | null {
  if (memToken) return memToken;
  if (typeof window === 'undefined') return null;
  memToken = localStorage.getItem('horizon.token');
  return memToken;
}

export function getRefreshToken(): string | null {
  if (memRefresh) return memRefresh;
  if (typeof window === 'undefined') return null;
  memRefresh = localStorage.getItem('horizon.refresh');
  return memRefresh;
}

function clearAuth(): void {
  setAccessToken(null);
  setRefreshToken(null);
}

function redirectToLogin(): void {
  if (typeof window === 'undefined') return;
  const next = window.location.pathname + window.location.search;
  if (window.location.pathname === '/login') return;
  window.location.replace(`/login?next=${encodeURIComponent(next)}`);
}

let refreshPromise: Promise<string | null> | null = null;

async function tryRefresh(): Promise<string | null> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { accessToken: string; refreshToken?: string };
      setAccessToken(data.accessToken);
      if (data.refreshToken) setRefreshToken(data.refreshToken);
      return data.accessToken;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function doFetch(path: string, init: RequestInit, token: string | null): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(`${BASE}${path}`, { ...init, headers });
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let token = getAccessToken();
  let res = await doFetch(path, init, token);

  if (res.status === 401 && !path.startsWith('/auth/')) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      token = refreshed;
      res = await doFetch(path, init, token);
    } else {
      clearAuth();
      redirectToLogin();
      throw new Error('Session expired, please sign in again.');
    }
    if (res.status === 401) {
      clearAuth();
      redirectToLogin();
      throw new Error('Session expired, please sign in again.');
    }
  }

  if (!res.ok) {
    let detail = `${res.status}`;
    const body = await res.text();
    if (body) {
      try {
        const json = JSON.parse(body);
        detail = json?.error?.message ?? json?.message ?? body.slice(0, 200);
      } catch {
        detail = body.slice(0, 200);
      }
    }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as unknown as T;
  return (await res.json()) as T;
}

export const api = {
  async register(body: RegisterRequest) {
    return request<{ id: string; email: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  async login(body: LoginRequest): Promise<AuthResponse> {
    const res = await request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    setAccessToken(res.tokens.accessToken);
    setRefreshToken(res.tokens.refreshToken);
    return res;
  },
  async logout() {
    const refreshToken = getRefreshToken();
    clearAuth();
    return request<{ ok: true }>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    });
  },
  async listChats(): Promise<ChatDto[]> {
    return request('/chats');
  },
  async createChat(body: CreateChatRequest): Promise<ChatDto> {
    return request('/chats', { method: 'POST', body: JSON.stringify(body) });
  },
  async renameChat(chatId: string, title: string): Promise<ChatDto> {
    return request(`/chats/${chatId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
  },
  async deleteChat(chatId: string): Promise<void> {
    await request<void>(`/chats/${chatId}`, { method: 'DELETE' });
  },
  async getMessages(chatId: string): Promise<MessageDto[]> {
    return request(`/chats/${chatId}/messages`);
  },
  async sendMessage(chatId: string, body: SendMessageRequest) {
    return request<{
      message: MessageDto;
      task: TaskDto | null;
      reply?: MessageDto;
      mode: 'chat' | 'task';
      modeReason: string;
    }>(`/chats/${chatId}/messages`, { method: 'POST', body: JSON.stringify(body) });
  },
  async listTasks(): Promise<TaskDto[]> {
    return request('/tasks');
  },
  async createTask(body: CreateTaskRequest): Promise<TaskDto> {
    return request('/tasks', { method: 'POST', body: JSON.stringify(body) });
  },
  async getTask(id: string): Promise<TaskDto> {
    return request(`/tasks/${id}`);
  },
  async cancelTask(id: string) {
    return request<{ cancelled: true }>(`/tasks/${id}/cancel`, { method: 'POST' });
  },
  async listFiles(opts?: { source?: 'all' | 'generated' | 'uploaded'; limit?: number }): Promise<
    FileDto[]
  > {
    const params = new URLSearchParams();
    if (opts?.source) params.set('source', opts.source);
    if (opts?.limit) params.set('limit', String(opts.limit));
    const qs = params.toString();
    return request(`/files${qs ? `?${qs}` : ''}`);
  },
  async getFile(id: string, withUrl = false): Promise<FileDto> {
    return request(`/files/${id}${withUrl ? '?download=1' : ''}`);
  },
  async initUpload(body: UploadInitRequest): Promise<UploadInitResponse> {
    return request('/files/init-upload', { method: 'POST', body: JSON.stringify(body) });
  },
  async finalizeUpload(fileId: string, body: { storageKey: string; name: string; sha256: string }) {
    return request<FileDto>(`/files/${fileId}/finalize`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
};
