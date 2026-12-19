import type { TownUpdate } from "../town-live";

type Listener = (update: TownUpdate) => void;
const runtime = globalThis as typeof globalThis & { doodleVerseChannels?: Map<string, Set<Listener>> };
const channels = runtime.doodleVerseChannels ??= new Map<string, Set<Listener>>();

export function subscribeToTown(event: string, listener: Listener) {
  const listeners = channels.get(event) ?? new Set<Listener>();
  channels.set(event, listeners);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) channels.delete(event);
  };
}

export function publishTownUpdate(event: string, update: TownUpdate) {
  for (const listener of channels.get(event) ?? []) listener(update);
}
