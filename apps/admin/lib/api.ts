'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? '';

export const CHANNEL_STORAGE_KEY = 'arclight.channel';

/**
 * The channel chosen in the workspace switcher. An empty value means "use the
 * server default", which keeps single-channel installs unchanged.
 */
export function getActiveChannel(): string | null {
  if (typeof window === 'undefined') return null;
  const value = window.localStorage.getItem(CHANNEL_STORAGE_KEY);
  return value && value.trim() ? value.trim() : null;
}

export function setActiveChannel(code: string | null): void {
  if (typeof window === 'undefined') return;
  if (code) window.localStorage.setItem(CHANNEL_STORAGE_KEY, code);
  else window.localStorage.removeItem(CHANNEL_STORAGE_KEY);
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const channel = getActiveChannel();
  const response = await fetch(`${BASE}/api${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(channel ? { 'x-channel-code': channel } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (response.status === 401) {
    const record = payload as Record<string, unknown> | null;
    const raw = record?.message;
    // Login failures are 401s too — surface the real reason instead of the
    // generic "session expired" copy, and only redirect outside /login.
    const onLogin = typeof window !== 'undefined' && window.location.pathname.startsWith('/login');
    if (!onLogin) {
      if (typeof window !== 'undefined') window.location.href = '/login/';
      throw new ApiError('Your session expired, please sign in again', 401);
    }
    const message = Array.isArray(raw)
      ? raw.join(' ')
      : typeof raw === 'string'
        ? raw
        : 'Incorrect email or password';
    throw new ApiError(message, 401);
  }

  if (!response.ok) {
    const record = payload as Record<string, unknown> | null;
    const raw = record?.message;
    const message = Array.isArray(raw)
      ? raw.join(' ')
      : typeof raw === 'string'
        ? raw
        : 'Something went wrong. Please try again.';
    // A channel can be deleted from another session; dropping the stale choice
    // and reloading returns the workspace to the default channel.
    if (response.status === 400 && message.startsWith('Unknown channel') && typeof window !== 'undefined') {
      setActiveChannel(null);
      window.location.reload();
    }
    throw new ApiError(message, response.status);
  }

  return payload as T;
}

export function useApi<T>(path: string | null): {
  data: T | null;
  error: string | null;
  loading: boolean;
  refetch: () => void;
} {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(path));
  const [nonce, setNonce] = useState(0);
  const requestId = useRef(0);
  const lastPath = useRef<string | null>(path);

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    const id = requestId.current + 1;
    requestId.current = id;
    const controller = new AbortController();
    setLoading(true);
    // Drop the previous response when the query itself changes so consumers do
    // not render stale rows; a plain refetch keeps the current data visible.
    if (lastPath.current !== path) {
      lastPath.current = path;
      setData(null);
    }
    api<T>(path, { signal: controller.signal })
      .then((result) => {
        if (requestId.current !== id) return;
        setData(result);
        setError(null);
      })
      .catch((cause: Error) => {
        if (requestId.current !== id || cause.name === 'AbortError') return;
        setError(cause.message);
      })
      .finally(() => {
        if (requestId.current !== id) return;
        setLoading(false);
      });

    return () => controller.abort();
  }, [path, nonce]);

  const refetch = useCallback(() => setNonce((value) => value + 1), []);
  return { data, error, loading, refetch };
}

export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
