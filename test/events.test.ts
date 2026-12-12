import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/events/bus';

interface TestEvents {
  'a.one': number;
  'a.two': string;
  'b.one': boolean;
}

function makeBus(): EventBus<TestEvents> {
  return new EventBus<TestEvents>();
}

describe('event bus', () => {
  it('delivers exact events and unsubscribes', () => {
    const bus = makeBus();
    const handler = vi.fn();
    const off = bus.on('a.one', handler);

    bus.emit('a.one', 1);
    bus.emit('a.one', 2);
    off();
    bus.emit('a.one', 3);

    expect(handler.mock.calls).toEqual([[1], [2]]);
  });

  it('matches a trailing wildcard and leaves other prefixes alone', () => {
    const bus = makeBus();
    const handler = vi.fn();
    bus.on('a.*', handler);

    bus.emit('a.one', 1);
    bus.emit('a.two', 'x');
    bus.emit('b.one', true);

    expect(handler.mock.calls).toEqual([[1], ['x']]);
  });

  it('runs a once handler exactly once', () => {
    const bus = makeBus();
    const handler = vi.fn();
    bus.once('a.one', handler);

    bus.emit('a.one', 1);
    bus.emit('a.one', 2);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(1);
  });

  it('reports every event through onAny', () => {
    const bus = makeBus();
    const handler = vi.fn();
    bus.onAny(handler);

    bus.emit('a.two', 'x');
    bus.emit('b.one', true);

    expect(handler.mock.calls).toEqual([
      ['a.two', 'x'],
      ['b.one', true],
    ]);
  });

  it('isolates a failing handler from the rest', () => {
    const bus = makeBus();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const second = vi.fn();
    bus.on('a.one', () => {
      throw new Error('boom');
    });
    bus.on('a.one', second);
    bus.onAny(() => {
      throw new Error('any boom');
    });

    bus.emit('a.one', 1);

    expect(second).toHaveBeenCalledWith(1);
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});
