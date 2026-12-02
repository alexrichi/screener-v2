import { describe, expect, it } from 'vitest';
import type { ExecutionHandlers, ExecutionRequest, IndicatorModel } from '@luxalgo/vela/plugin';
import { PineEngine } from '../src/lib/pineVela/engine';

function waitFor(check: () => boolean, timeout = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (check()) return resolve();
      if (Date.now() - started > timeout) return reject(new Error('timeout'));
      setTimeout(tick, 20);
    };
    tick();
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('inactive workspace gate', () => {
  it('skips live runs while hidden and recomputes once on activation', async () => {
    const bars = Array.from({ length: 4 }, (_, index) => ({
      time: index * 15 * 60_000,
      open: 100 + index,
      high: 110 + index,
      low: 90 + index,
      close: 100 + index,
      volume: 10,
    }));
    let active = false;
    const models: IndicatorModel[] = [];
    const engine = new PineEngine({ isActive: () => active });
    const prepared = await engine.prepare(
      `//@version=6
indicator("Gate")
plot(close, "Close")`,
      'gate',
    );
    const request = {
      prepared,
      market: { symbol: 'BINANCE:BTCUSDT.P', timeframe: '15' },
      bars,
      mode: 'static',
      historyState: 'complete',
    } as unknown as ExecutionRequest;
    const handlers = {
      onModel: (model: IndicatorModel) => models.push(model),
    } as unknown as ExecutionHandlers;

    const session = engine.execute(request, handlers);
    await waitFor(() => models.length > 0);
    const initial = models.length;

    session.notifyBars();
    session.notifyBars('complete');
    session.setVisibleRange({ left: bars[0]!.time, right: bars[bars.length - 1]!.time });
    await sleep(150);
    expect(models.length).toBe(initial);

    active = true;
    engine.nudge();
    await waitFor(() => models.length > initial);
    session.stop();

    expect(() => new PineEngine({ isActive: () => false }).nudge()).not.toThrow();
  });

  it('runs AI debug probes on a hidden workspace', async () => {
    const bars = Array.from({ length: 4 }, (_, index) => ({
      time: index * 15 * 60_000,
      open: 100 + index,
      high: 110 + index,
      low: 90 + index,
      close: 100 + index,
      volume: 10,
    }));
    const models: IndicatorModel[] = [];
    const engine = new PineEngine({ isActive: () => false });
    const prepared = await engine.prepare(
      `//@version=6
indicator("AI probe")
plot(close, "Close")`,
      'ai-debug-1',
    );
    const request = {
      prepared,
      market: { symbol: 'BINANCE:BTCUSDT.P', timeframe: '15' },
      bars,
      mode: 'static',
      historyState: 'complete',
    } as unknown as ExecutionRequest;
    const handlers = {
      onModel: (model: IndicatorModel) => models.push(model),
    } as unknown as ExecutionHandlers;

    const session = engine.execute(request, handlers);
    await waitFor(() => models.length > 0);
    const initial = models.length;

    session.notifyBars();
    await waitFor(() => models.length > initial);
    session.stop();
  });
});

describe('PineEngine intrabar feed', () => {
  it('fetches lower-timeframe bars through fetchSeries', async () => {
    const bars = Array.from({ length: 4 }, (_, index) => ({
      time: index * 15 * 60_000,
      open: 100 + index,
      high: 110 + index,
      low: 90 + index,
      close: 100 + index,
      volume: 10,
    }));
    const lower = Array.from({ length: 60 }, (_, index) => ({
      time: index * 60_000,
      open: 100 + index,
      high: 101 + index,
      low: 99 + index,
      close: 100 + index,
      volume: 1,
    }));
    const calls: Array<{ symbol: string; timeframe: string; limit?: number }> = [];
    const models: IndicatorModel[] = [];
    const errors: Error[] = [];
    const engine = new PineEngine();
    const prepared = await engine.prepare(
      `//@version=6
indicator("Intrabar")
[times, closes] = request.security_lower_tf(syminfo.tickerid, "1", [time, close])
plot(array.size(times), "Count")
plot(array.get(closes, 0), "First close")`,
      'probe',
    );
    const request = {
      prepared,
      market: { symbol: 'BINANCE:BTCUSDT.P', timeframe: '15' },
      bars,
      fetchSeries: async (symbol: string, timeframe: string, range: { limit?: number }) => {
        calls.push({ symbol, timeframe, limit: range.limit });
        return lower;
      },
      mode: 'static',
      historyState: 'complete',
    } as unknown as ExecutionRequest;
    const handlers = {
      onModel: (model: IndicatorModel) => models.push(model),
      onError: (error: Error) => errors.push(error),
    } as unknown as ExecutionHandlers;

    engine.execute(request, handlers);
    await waitFor(() => models.some((model) => {
      const count = model.series.find((series) => series.title === 'Count');
      return count?.kind === 'line' && count.points[0]?.value === 15;
    }) || errors.length > 0);

    expect(errors).toEqual([]);
    expect(calls[0]).toMatchObject({ symbol: 'BINANCE:BTCUSDT.P', timeframe: '1' });
    const model = models.find((candidate) => {
      const count = candidate.series.find((series) => series.title === 'Count');
      return count?.kind === 'line' && count.points[0]?.value === 15;
    })!;
    const count = model.series.find((series) => series.title === 'Count');
    expect(count?.kind).toBe('line');
    if (count?.kind !== 'line') throw new Error('Count series missing');
    expect(count.points[0]!.value).toBe(15);
    const first = model.series.find((series) => series.title === 'First close');
    if (first?.kind !== 'line') throw new Error('First close series missing');
    expect(first.points[0]!.value).toBe(100);
  });
});
