import { useEffect, useRef } from 'react';
import { EventBus } from '../events/bus';
import type { AppEventMap, AppEventName } from '../events/catalog';

/** The renderer's single event bus, shared by the socket bridge and the UI. */
export const appBus = new EventBus<AppEventMap>();

/** Subscribe from a component; the handler may change without re-subscribing. */
export function useAppEvent<K extends AppEventName>(
  name: K,
  handler: (payload: AppEventMap[K]) => void,
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(
    () => appBus.on(name, (payload) => handlerRef.current(payload)),
    [name],
  );
}
