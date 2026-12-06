import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AlertEvent, AlertRunnerRule } from '../src/types';

/**
 * Telegram delivery for sidecar-evaluated alerts. The bot token lives outside
 * the repo and never reaches the renderer; only its presence crosses the wire.
 */
export interface TelegramConfig {
  token: string;
  chatId: string;
}

export interface TelegramStatus {
  configured: boolean;
  chatId: string | null;
  /** The token itself is never sent back, only that one is set. */
  keySet: boolean;
  source: 'env' | 'file' | null;
  /** Where the file config lives; null when env variables provide it. */
  configFile: string | null;
}

const BODY_LIMIT = 8 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
const QUEUE_GAP_MS = 1_000;
const QUEUE_MAX = 50;

/**
 * `%APPDATA%\screener-v2\telegram.json` on Windows,
 * `~/.config/screener-v2/telegram.json` elsewhere. Same directory as `ai.json`.
 */
export function telegramConfigFile(env: NodeJS.ProcessEnv = process.env): string {
  if (env.TELEGRAM_CONFIG_FILE) return env.TELEGRAM_CONFIG_FILE;
  const base = env.APPDATA || path.join(os.homedir(), '.config');
  return path.join(base, 'screener-v2', 'telegram.json');
}

/** Both env vars must be set; env wins over the settings file. */
export function readTelegramConfig(env: NodeJS.ProcessEnv = process.env): TelegramConfig | null {
  const token = (env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const chatId = (env.TELEGRAM_CHAT_ID ?? '').trim();
  if (!token || !chatId) return null;
  return { token, chatId };
}

function readStoredConfig(): TelegramConfig | null {
  try {
    const raw = JSON.parse(readFileSync(telegramConfigFile(), 'utf8')) as Partial<TelegramConfig>;
    const token = typeof raw.token === 'string' ? raw.token.trim() : '';
    const chatId = typeof raw.chatId === 'string' ? raw.chatId.trim() : '';
    if (!token || !chatId) return null;
    return { token, chatId };
  } catch {
    return null;
  }
}

export function currentTelegramConfig(): {
  config: TelegramConfig;
  source: 'env' | 'file';
} | null {
  const fromEnv = readTelegramConfig();
  if (fromEnv) return { config: fromEnv, source: 'env' };
  const stored = readStoredConfig();
  return stored ? { config: stored, source: 'file' } : null;
}

export function telegramStatus(): TelegramStatus {
  const active = currentTelegramConfig();
  if (!active) {
    return {
      configured: false,
      chatId: null,
      keySet: false,
      source: null,
      configFile: telegramConfigFile(),
    };
  }
  return {
    configured: true,
    chatId: active.config.chatId,
    keySet: active.config.token.length > 0,
    source: active.source,
    configFile: active.source === 'file' ? telegramConfigFile() : null,
  };
}

/**
 * A blank token keeps the stored one; the field is write-only in the UI.
 * Replacing a saved token requires the explicit flag the settings form sends.
 */
export function normalizeTelegramConfig(
  input: Record<string, unknown>,
  previous: TelegramConfig | null,
): TelegramConfig {
  const chatId = String(input.chatId ?? '').trim();
  if (!chatId) throw new Error('Chat ID is required');
  const typed = typeof input.token === 'string' ? input.token.trim() : '';
  if (typed && previous?.token && typed !== previous.token && input.replaceKey !== true) {
    throw new Error('A bot token is already saved; confirm replacing it');
  }
  const token = typed === '' ? previous?.token ?? '' : typed;
  if (!token) throw new Error('Bot token is required');
  return { token, chatId };
}

/**
 * ponytail: plaintext JSON at 0600 in the user profile, like `ai.json`. Encrypt
 * it with the OS keychain if this file ever needs to leave the machine.
 */
export function saveTelegramConfig(input: Record<string, unknown>): TelegramStatus {
  const previous = currentTelegramConfig();
  const config = normalizeTelegramConfig(input, previous?.config ?? null);
  const file = telegramConfigFile();
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmp, file);
  return telegramStatus();
}

/** Removes the settings file; environment variables are left alone. */
export function clearTelegramConfig(): TelegramStatus {
  rmSync(telegramConfigFile(), { force: true });
  return telegramStatus();
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The Pine engine's call-site id for a plain `alert()` (optionally a function caller). */
const CALL_SITE = /^__cs\d+(?::__cs\d+)*$/;

/** The exact message Telegram delivers for one fired alert (HTML parse mode). */
export function formatTelegramAlert(event: AlertEvent, rule: AlertRunnerRule): string {
  const internalSite = CALL_SITE.test(event.site ?? '');
  const displayName =
    rule.kind === 'chart' && internalSite ? rule.indicatorTitle || rule.name : rule.name;
  const displaySite = internalSite
    ? rule.kind === 'chart'
      ? rule.includeAlert
        ? 'alert()'
        : rule.sites[0] ?? 'alert()'
      : ''
    : event.site ?? '';
  const name = escapeHtml(displayName);
  const site = displaySite ? escapeHtml(displaySite) : '';
  // Price rules fire on the 1m stream while their stored timeframe is the
  // chart context; the event carries the timeframe that actually fired.
  const timeframe = escapeHtml(event.timeframe || rule.timeframe);
  const lines = [
    `<b>${escapeHtml(event.symbol)}</b> · ${timeframe}`,
    site && site !== name ? `${name} · ${site}` : name,
  ];
  if (event.message) lines.push(escapeHtml(event.message));
  if (typeof event.price === 'number' && Number.isFinite(event.price)) {
    lines.push(`Price: ${event.price}`);
  }
  return lines.join('\n');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * One send. A 429 waits `min(retry_after, 10)` seconds and retries once.
 * Errors carry Telegram's description, never the request URL or the token.
 */
export async function sendTelegramNow(text: string): Promise<void> {
  const active = currentTelegramConfig();
  if (!active) throw new Error('Telegram is not configured');
  const { token, chatId } = active.config;
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const body = JSON.stringify({
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  });
  const post = (): Promise<Response> =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

  let response = await post();
  if (response.status === 429) {
    const payload = (await response.json().catch(() => null)) as {
      parameters?: { retry_after?: unknown };
    } | null;
    const retry = Number(payload?.parameters?.retry_after);
    const wait = Number.isFinite(retry) ? Math.min(retry, 10) : 1;
    await delay(Math.max(0, wait) * 1000);
    response = await post();
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { description?: unknown } | null;
    const description =
      typeof payload?.description === 'string'
        ? payload.description
        : `Telegram responded ${response.status}`;
    throw new Error(description);
  }
}

let chain: Promise<void> = Promise.resolve();
let pending = 0;

/**
 * Serialized delivery used by alert delivery: one message at a time, a ~1 s
 * gap between sends, and a hard cap so a burst drops instead of growing memory.
 */
export function sendTelegram(text: string): Promise<void> {
  if (pending >= QUEUE_MAX) {
    console.warn('[telegram] queue is full; dropping an alert');
    return Promise.resolve();
  }
  pending += 1;
  const run = chain.then(() => sendTelegramNow(text));
  // Keep the shared chain alive when one message fails, and pace the next send.
  chain = run
    .catch(() => {})
    .then(() => delay(QUEUE_GAP_MS))
    .finally(() => {
      pending -= 1;
    });
  return run;
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
  });
  res.end(JSON.stringify(body));
}

async function readBody(req: http.IncomingMessage, limit = BODY_LIMIT): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > limit) throw new Error('Telegram request body is too large');
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  // A JSON content type cannot be set by a cross-origin "simple" request, so
  // this rejects a hostile page posting to the loopback route without a
  // preflight (the preflight does not allow the header).
  const type = String(req.headers['content-type'] ?? '').toLowerCase();
  if (!type.startsWith('application/json')) {
    throw new Error('Content-Type must be application/json');
  }
  const text = (await readBody(req)).toString('utf8');
  if (!text.trim()) return {};
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Telegram request body must be a JSON object');
  }
  return parsed as Record<string, unknown>;
}

const TEST_MESSAGE = 'Screener test alert\nTelegram is connected.';

/** Returns true when the request belongs to the Telegram surface. */
export async function handleTelegram(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  path: string,
): Promise<boolean> {
  if (!path.startsWith('/telegram')) return false;

  if (path === '/telegram/status') {
    send(res, 200, telegramStatus());
    return true;
  }

  if (path === '/telegram/config') {
    if (req.method === 'POST') {
      if (currentTelegramConfig()?.source === 'env') {
        send(res, 409, {
          error: 'TELEGRAM_BOT_TOKEN is set in the environment; unset it to edit here',
        });
        return true;
      }
      try {
        send(res, 200, saveTelegramConfig(await readJson(req)));
      } catch (error) {
        send(res, 400, { error: errorMessage(error) });
      }
      return true;
    }
    if (req.method === 'DELETE') {
      if (currentTelegramConfig()?.source === 'env') {
        send(res, 409, {
          error: 'TELEGRAM_BOT_TOKEN is set in the environment; unset it to disable Telegram',
        });
        return true;
      }
      try {
        send(res, 200, clearTelegramConfig());
      } catch (error) {
        send(res, 400, { error: errorMessage(error) });
      }
      return true;
    }
    send(res, 405, { error: 'Method not allowed' });
    return true;
  }

  if (path === '/telegram/test') {
    if (req.method !== 'POST') {
      send(res, 405, { error: 'Method not allowed' });
      return true;
    }
    if (!currentTelegramConfig()) {
      send(res, 400, { error: 'Telegram is not configured' });
      return true;
    }
    try {
      await sendTelegramNow(TEST_MESSAGE);
      send(res, 200, telegramStatus());
    } catch (error) {
      send(res, 502, { error: errorMessage(error) });
    }
    return true;
  }

  send(res, 404, { error: `Unknown Telegram route "${path}"` });
  return true;
}
