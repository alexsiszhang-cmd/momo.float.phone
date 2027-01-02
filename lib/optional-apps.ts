import { mixSessionIdFromIconId, type IconId } from "./desktop-config";

// Installation is device-local. Never remove records, change a layout or include
// these preferences in another user's backup.
export const OPTIONAL_APPS = [
  "xiaohongshu", "cocreate", "shopping", "reading", "dwelling",
  "diary", "facing", "music", "mixology",
] as const satisfies readonly IconId[];
export type OptionalApp = typeof OPTIONAL_APPS[number];
const key = "float:disabled-builtins:v1";
const eventName = "float:builtins-changed";
const defaults: ReadonlySet<OptionalApp> = new Set();
let previous: string | null = null;
let disabled = defaults;
const optional = (id: string): id is OptionalApp => OPTIONAL_APPS.some(app => app === id);

export function disabledApps(): ReadonlySet<OptionalApp> {
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw !== previous) {
      const ids = raw ? JSON.parse(raw) : [];
      disabled = Array.isArray(ids) ? new Set(ids.filter(optional)) : defaults;
      previous = raw;
    }
  } catch { return disabled; }
  return disabled;
}

export function appInstalled(id: string, off = disabledApps()) {
  const app = mixSessionIdFromIconId(id) ? "mixology" : id;
  return !optional(app) || !off.has(app);
}

export function setAppInstalled(id: OptionalApp, installed: boolean) {
  if (!optional(id)) throw new Error("此应用不可卸载");
  const next = new Set(disabledApps());
  if (installed) next.delete(id);
  else next.add(id);
  window.localStorage.setItem(key, JSON.stringify([...next]));
  window.dispatchEvent(new Event(eventName));
}

export function subscribeApps(listener: () => void) {
  const refresh = (e: StorageEvent) => { if (e.key === key || e.key === null) listener(); };
  window.addEventListener(eventName, listener);
  window.addEventListener("storage", refresh);
  window.addEventListener("pageshow", listener);
  return () => {
    window.removeEventListener(eventName, listener);
    window.removeEventListener("storage", refresh);
    window.removeEventListener("pageshow", listener);
  };
}
