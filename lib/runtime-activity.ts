// Only publish coarse foreground and generation state. Never include prompts,
// character/session IDs, credentials, provider responses or error text.
type Kind = "chat" | "story" | "image";
type Outcome = "completed" | "failed" | "stopped";
const listeners = new Set<() => void>();
const running = new Map<symbol, { kind: Kind; startedAt: number }>();
let currentApp = "desktop";
let last: { kind: Kind; phase: Outcome | "started"; at: number; elapsedMs: number } | null = null;
function emit() {
  for (const fn of [...listeners]) {
    try {
      fn();
    } catch {
      /* An extension must not interrupt generation. */
    }
  }
}
export function watchActivity(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function setForeground(app: string | null) {
  const next = app?.startsWith("custom_app:")
    ? "custom"
    : app?.startsWith("mix_session:")
      ? "mixology"
      : app || "desktop";
  if (currentApp !== next) {
    currentApp = next;
    emit();
  }
}
export function readActivity() {
  const now = Date.now();
  return {
    app: currentApp,
    running: [...running.values()].map(({ kind, startedAt }) => ({
      kind,
      startedAt,
      elapsedMs: Math.max(0, now - startedAt),
    })),
    last: last && { ...last },
  };
}
export function startActivity(kind: Kind, signal?: AbortSignal) {
  const key = Symbol(),
    startedAt = Date.now();
  const abort = () => finish("stopped");
  function finish(phase: Outcome = "completed") {
    if (!running.delete(key)) return;
    signal?.removeEventListener("abort", abort);
    const at = Date.now();
    last = { kind, phase, at, elapsedMs: Math.max(0, at - startedAt) };
    emit();
  }
  running.set(key, { kind, startedAt });
  signal?.addEventListener("abort", abort, { once: true });
  last = { kind, phase: "started", at: startedAt, elapsedMs: 0 };
  if (signal?.aborted) abort();
  else emit();
  return finish;
}
