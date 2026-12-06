import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatTelegramAlert,
  normalizeTelegramConfig,
  readTelegramConfig,
  sendTelegramNow,
  telegramStatus,
  type TelegramConfig,
} from '../sidecar/telegram';
import type { AlertEvent, AlertRunnerRule, ChartAlertRule } from '../src/types';

const dir = mkdtempSync(path.join(os.tmpdir(), 'screener-telegram-'));
const configFile = path.join(dir, 'telegram.json');
const original = {
  token: process.env.TELEGRAM_BOT_TOKEN,
  chat: process.env.TELEGRAM_CHAT_ID,
  file: process.env.TELEGRAM_CONFIG_FILE,
};

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

function rule(overrides: Partial<ChartAlertRule> = {}): AlertRunnerRule {
  return {
    version: 1,
    id: 'r1',
    kind: 'chart',
    name: 'Probe',
    target: {
      kind: 'instrument',
      venue: 'binance',
      velaSymbol: 'BINANCE:BTCUSDT.P',
      symbol: 'BTCUSDT.P',
    },
    timeframe: '15',
    notify: { toast: false, sound: false, system: false, telegram: true },
    enabled: true,
    createdAt: 1,
    updatedAt: 1,
    lastFiredAt: null,
    fireCount: 0,
    script: 'indicator("a")\nalert("hi")\n',
    inputs: {},
    sites: ['Bullish'],
    includeAlert: false,
    frequency: 'once-per-bar-close',
    indicatorTitle: 'Probe',
    targets: ['BINANCE:BTCUSDT.P'],
    ...overrides,
  };
}

function event(overrides: Partial<AlertEvent> = {}): AlertEvent {
  return {
    id: 'ev1',
    kind: 'rule',
    ruleId: 'r1',
    venue: 'binance',
    velaSymbol: 'BINANCE:BTCUSDT.P',
    symbol: 'BTC<&>USDT.P',
    timeframe: '1',
    source: 'Probe',
    site: 'Bull <&> Bear',
    message: 'Price > 100 & rising',
    price: 101.5,
    time: 1,
    receivedAt: 1,
    ...overrides,
  };
}

beforeEach(() => {
  process.env.TELEGRAM_CONFIG_FILE = configFile;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_CHAT_ID;
  rmSync(configFile, { force: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  if (original.token === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
  else process.env.TELEGRAM_BOT_TOKEN = original.token;
  if (original.chat === undefined) delete process.env.TELEGRAM_CHAT_ID;
  else process.env.TELEGRAM_CHAT_ID = original.chat;
  if (original.file === undefined) delete process.env.TELEGRAM_CONFIG_FILE;
  else process.env.TELEGRAM_CONFIG_FILE = original.file;
});

describe('Telegram sidecar config', () => {
  it('status never exposes the bot token', () => {
    process.env.TELEGRAM_BOT_TOKEN = 'super-secret-token';
    process.env.TELEGRAM_CHAT_ID = '12345';
    const status = telegramStatus();
    expect(status).toMatchObject({
      configured: true,
      chatId: '12345',
      keySet: true,
      source: 'env',
    });
    expect(JSON.stringify(status)).not.toContain('super-secret-token');
  });

  it('env wins over the settings file', () => {
    writeFileSync(configFile, JSON.stringify({ token: 'file-token', chatId: 'file-chat' }));
    process.env.TELEGRAM_BOT_TOKEN = 'env-token';
    process.env.TELEGRAM_CHAT_ID = 'env-chat';
    const status = telegramStatus();
    expect(status.source).toBe('env');
    expect(status.chatId).toBe('env-chat');
    expect(status.configFile).toBeNull();
    // A lone env var does not configure Telegram.
    expect(readTelegramConfig({ TELEGRAM_BOT_TOKEN: 'env-token' } as NodeJS.ProcessEnv)).toBeNull();
  });

  it('keeps a blank token and replaces it with replaceKey', () => {
    const previous: TelegramConfig = { token: 'keep-token', chatId: 'old' };
    expect(normalizeTelegramConfig({ chatId: ' 123 ', token: '' }, previous)).toEqual({
      token: 'keep-token',
      chatId: '123',
    });
    expect(() => normalizeTelegramConfig({ chatId: '123', token: 'new-token' }, previous)).toThrow(
      /already saved/i,
    );
    expect(
      normalizeTelegramConfig({ chatId: '123', token: 'new-token', replaceKey: true }, previous)
        .token,
    ).toBe('new-token');
  });
});

describe('Telegram alert formatting', () => {
  it('formats an escaped alert with symbol, timeframe and price', () => {
    const text = formatTelegramAlert(event(), rule({ name: 'My <Rule> & Co' }));
    expect(text).toBe(
      [
        '<b>BTC&lt;&amp;&gt;USDT.P</b> · 1',
        'My &lt;Rule&gt; &amp; Co · Bull &lt;&amp;&gt; Bear',
        'Price &gt; 100 &amp; rising',
        'Price: 101.5',
      ].join('\n'),
    );
  });

  it('shows the indicator and alert() for an internal Pine call site', () => {
    const text = formatTelegramAlert(
      event({ site: '__cs3' }),
      rule({ indicatorTitle: 'My <Probe>', includeAlert: true, sites: [] }),
    );
    expect(text).toBe(
      [
        '<b>BTC&lt;&amp;&gt;USDT.P</b> · 1',
        'My &lt;Probe&gt; · alert()',
        'Price &gt; 100 &amp; rising',
        'Price: 101.5',
      ].join('\n'),
    );
  });

  it('handles a composite call site and an empty indicator title', () => {
    const text = formatTelegramAlert(
      event({ site: '__cs3:__cs7' }),
      rule({ indicatorTitle: '', includeAlert: true, sites: [] }),
    );
    expect(text).toContain('Probe · alert()');
    expect(text).not.toContain('__cs');
  });

  it('falls back to the selected condition when includeAlert is off', () => {
    const text = formatTelegramAlert(
      event({ site: '__cs3' }),
      rule({ sites: ['Bull <Cross>'], includeAlert: false }),
    );
    expect(text).toContain('Probe · Bull &lt;Cross&gt;');
  });

  it('keeps the price-rule header untouched', () => {
    const priceRule: AlertRunnerRule = {
      version: 1,
      id: 'p1',
      kind: 'price',
      name: 'BZUSDT.P Crossing 91.68',
      target: {
        kind: 'instrument',
        venue: 'binance',
        velaSymbol: 'BINANCE:BZUSDT.P',
        symbol: 'BZUSDT.P',
      },
      timeframe: '15',
      price: 91.68,
      priceText: '91.68',
      condition: 'crossing-down',
      frequency: 'once',
      notify: { toast: false, sound: false, system: false, telegram: true },
      enabled: true,
      createdAt: 1,
      updatedAt: 1,
      lastFiredAt: null,
      fireCount: 0,
      targets: ['BINANCE:BZUSDT.P'],
    };
    const text = formatTelegramAlert(
      event({
        symbol: 'BZUSDT.P',
        site: 'Crossing down',
        message: 'BZUSDT.P crossed down 91.69',
        price: 91.69,
      }),
      priceRule,
    );
    expect(text).toBe(
      [
        '<b>BZUSDT.P</b> · 1',
        'BZUSDT.P Crossing 91.68 · Crossing down',
        'BZUSDT.P crossed down 91.69',
        'Price: 91.69',
      ].join('\n'),
    );
  });
});

describe('Telegram delivery', () => {
  it('sends a message with the Telegram payload', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'bot-token';
    process.env.TELEGRAM_CHAT_ID = '777';
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await sendTelegramNow('hello');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://api.telegram.org/botbot-token/sendMessage');
    expect(JSON.parse(String(init?.body))).toEqual({
      chat_id: '777',
      text: 'hello',
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
  });

  it('retries once after a 429 with retry_after', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'bot-token';
    process.env.TELEGRAM_CHAT_ID = '777';
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ parameters: { retry_after: 0 } }, 429))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await sendTelegramNow('retry');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws a description without the token', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'super-secret-token';
    process.env.TELEGRAM_CHAT_ID = '777';
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
    fetchMock.mockResolvedValue(
      jsonResponse({ description: 'Bad Request: chat not found' }, 400),
    );
    vi.stubGlobal('fetch', fetchMock);

    const error = await sendTelegramNow('x').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('Bad Request: chat not found');
    expect((error as Error).message).not.toContain('super-secret-token');
  });

  it('throws when Telegram is not configured', async () => {
    await expect(sendTelegramNow('x')).rejects.toThrow(/not configured/i);
  });
});

