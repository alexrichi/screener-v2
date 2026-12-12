export type Unsubscribe = () => void;
export type EventHandler<T> = (payload: T) => void;
export type AnyEventHandler = (name: string, payload: unknown) => void;

/**
 * A small synchronous typed event bus.
 *
 * - `on` returns an unsubscribe; exact names and a trailing `.*` wildcard are
 *   supported (`screener.*` matches `screener.patch`).
 * - Every handler runs in its own try/catch: one failing subscriber cannot
 *   starve the others or the frame that emitted the event.
 * - `onAny` is for the transport bridge and debugging, not business logic.
 */
export class EventBus<Events extends object> {
  private readonly handlers = new Map<string, Set<EventHandler<unknown>>>();
  private readonly anyHandlers = new Set<AnyEventHandler>();

  on<K extends keyof Events & string>(
    name: K,
    handler: EventHandler<Events[K]>,
  ): Unsubscribe;
  on(prefix: string, handler: EventHandler<Events[keyof Events]>): Unsubscribe;
  // The implementation is intentionally wide; the overloads above are the API.
  on(name: string, handler: EventHandler<any>): Unsubscribe {
    let set = this.handlers.get(name);
    if (!set) {
      set = new Set();
      this.handlers.set(name, set);
    }
    const wrapped = handler as EventHandler<unknown>;
    set.add(wrapped);
    return () => {
      set.delete(wrapped);
      if (set.size === 0 && this.handlers.get(name) === set) this.handlers.delete(name);
    };
  }

  once<K extends keyof Events & string>(
    name: K,
    handler: EventHandler<Events[K]>,
  ): Unsubscribe {
    const off = this.on(name, (payload) => {
      off();
      handler(payload);
    });
    return off;
  }

  onAny(handler: AnyEventHandler): Unsubscribe {
    this.anyHandlers.add(handler);
    return () => this.anyHandlers.delete(handler);
  }

  emit<K extends keyof Events & string>(name: K, payload: Events[K]): void {
    const deliver = (handler: EventHandler<unknown>) => {
      try {
        handler(payload);
      } catch (error) {
        console.error(`[events] handler failed for ${name}`, error);
      }
    };

    this.handlers.get(name)?.forEach(deliver);
    for (const [pattern, set] of this.handlers) {
      if (!pattern.endsWith('.*')) continue;
      const prefix = pattern.slice(0, -2);
      if (name === prefix || name.startsWith(`${prefix}.`)) set.forEach(deliver);
    }
    for (const handler of this.anyHandlers) {
      try {
        handler(name, payload);
      } catch (error) {
        console.error(`[events] onAny handler failed for ${name}`, error);
      }
    }
  }
}
