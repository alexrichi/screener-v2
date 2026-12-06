import { sidecarBaseUrl } from '../venues/sidecar';

/** Telegram delivery for sidecar-evaluated alerts; the token never leaves the sidecar. */
export interface TelegramStatus {
  configured: boolean;
  chatId: string | null;
  keySet: boolean;
  source: 'env' | 'file' | null;
  configFile: string | null;
}

/** The last status the sidecar reported; false until one arrives. */
let cachedStatus: TelegramStatus | null = null;

/** Whether new alerts should default their Telegram channel on. */
export function telegramConfigured(): boolean {
  return cachedStatus?.configured === true;
}

async function request(path: string, init?: RequestInit): Promise<TelegramStatus> {
  const response = await fetch(`${sidecarBaseUrl()}${path}`, init);
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error: unknown }).error)
        : `Sidecar ${response.status}`;
    throw new Error(detail);
  }
  const status = body as TelegramStatus;
  cachedStatus = status;
  return status;
}

export async function fetchTelegramStatus(): Promise<TelegramStatus> {
  return request('/telegram/status');
}

/** The token is write-only: a blank token keeps the saved one. */
export async function saveTelegramConfig(input: {
  token?: string;
  chatId?: string;
  replaceKey?: boolean;
}): Promise<TelegramStatus> {
  return request('/telegram/config', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function testTelegram(): Promise<TelegramStatus> {
  return request('/telegram/test', { method: 'POST' });
}

export async function clearTelegramConfig(): Promise<TelegramStatus> {
  return request('/telegram/config', { method: 'DELETE' });
}
