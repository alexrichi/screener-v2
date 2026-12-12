import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function source(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

describe('screener core boundary', () => {
  it('keeps the core free of HTTP, WebSocket servers, Electron and the host', () => {
    const core = source('sidecar/core.ts');
    expect(core).not.toMatch(/from 'node:http'/);
    expect(core).not.toMatch(/from 'node:https'/);
    expect(core).not.toMatch(/WebSocketServer/);
    expect(core).not.toMatch(/from 'electron'/);
    expect(core).not.toMatch(/from '\.\/server'/);
  });

  it('keeps venue adapters and stream wiring out of the composition root', () => {
    const server = source('sidecar/server.ts');
    expect(server).not.toMatch(
      /venues\/(binance|binanceSpot|okx|bybit|bitget|hyperliquid|coinbase)'/,
    );
    expect(server).not.toMatch(/from '\.\/venueStreams'/);
    expect(server).not.toMatch(/from '\.\/stream'/);
    expect(server).toContain("from './core'");
  });

  it('lets each adapter own its stream, not the core or the sidecar modules', () => {
    const core = source('sidecar/core.ts');
    expect(core).not.toMatch(/from '\.\/stream'/);
    expect(core).not.toMatch(/from '\.\/ws'/);
    expect(core).not.toMatch(/from '\.\/venueStreams'/);

    const adapters = [
      'binance',
      'binanceSpot',
      'okx',
      'bybit',
      'bitget',
      'hyperliquid',
      'coinbase',
      'fake',
    ];
    for (const name of adapters) {
      const adapter = source(`src/venues/${name}.ts`);
      expect(adapter).not.toMatch(/from '[^']*sidecar[^']*'/);
      expect(adapter).toContain('createStream(');
    }
  });
});
