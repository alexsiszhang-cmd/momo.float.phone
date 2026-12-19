"use client";
import { useLayoutEffect, useSyncExternalStore, type ReactNode } from "react";

// Keep transient tokens local to the live bubble. Updating this store must
// not render the message history or rebuild the composer's event handlers.
export function createPreview<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => value,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    publish(next: T) {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((fn) => fn());
    },
  };
}

export function StreamPreview<T>({
  store,
  follow,
  children,
}: {
  store: ReturnType<typeof createPreview<T>>;
  follow?: () => void;
  children: (value: T) => ReactNode;
}) {
  const value = useSyncExternalStore(store.subscribe, store.read, store.read);
  useLayoutEffect(() => {
    if (value) follow?.();
  }, [value, follow]);
  return <>{children(value)}</>;
}
