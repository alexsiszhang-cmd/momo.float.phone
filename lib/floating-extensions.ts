import { readActivity, watchActivity } from "./runtime-activity";

export type ExtensionKind = "app" | "plugin";
export type ExtensionOwner = {
  kind: ExtensionKind;
  id: string;
  name: string;
  permissions: readonly string[];
};
export type WidgetSpec = {
  icon?: string;
  size?: number;
  label?: string;
  html?: string;
  width?: number;
  height?: number;
  icons?: Partial<Record<"story" | "chat" | "image", string>>;
};
export type FloatPrefs = {
  enabled: boolean;
  auto: boolean;
  activity: boolean;
  scope: "desktop" | "all" | "selected";
  pages: string[];
  x?: number;
  y?: number;
};
export const ownerKey = (o: ExtensionOwner) => o.kind + ":" + o.id;
const prefix = "phone.floating.v1/";
const defaults: FloatPrefs = {
  enabled: false,
  auto: false,
  activity: false,
  scope: "desktop",
  pages: ["desktop"],
};
const subscribers = new Set<() => void>();
let version = 0;
export const revision = () => version;
function changed() {
  version++;
  subscribers.forEach((fn) => fn());
}
export function onFloatChange(fn: () => void) {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(prefix + key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, data: unknown) {
  if (data === undefined) localStorage.removeItem(prefix + key);
  else localStorage.setItem(prefix + key, JSON.stringify(data));
}
export function preferences(o: ExtensionOwner): FloatPrefs {
  const s = read(ownerKey(o), defaults);
  const enabled = o.permissions.includes("ui.floating") && s.enabled === true;
  return {
    ...defaults,
    ...s,
    enabled,
    auto: enabled && s.auto === true,
    activity: s.activity === true && o.permissions.includes("activity.read"),
  };
}
export function activityFor(o: ExtensionOwner) {
  if (!preferences(o).activity) throw Error("请先在权限设置中允许感知应用状态");
  return readActivity();
}
export function observeActivity(o: ExtensionOwner, fn: (value: ReturnType<typeof readActivity>) => void) {
  return watchActivity(() => {
    if (preferences(o).activity) fn(readActivity());
  });
}
const live = new Map<string, WidgetSpec>();
const paused = new Set<string>();
// Plugins can register while permissions are off. Registration itself never
// turns on the overlay or restores a disabled plugin.
const plugins = new Map<string, { owner: ExtensionOwner; spec: WidgetSpec }>();
export function registeredPlugins() {
  return [...plugins.values()].map((item) => item.owner);
}
function normalize(input: WidgetSpec) {
  const image = (v?: string) =>
    typeof v === "string" && /^data:image\/(png|jpeg|gif|webp|avif);base64,/i.test(v) ? v : undefined;
  const number = (v: number | undefined, d: number, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d;
  const spec: WidgetSpec = {
    icon: image(input.icon),
    size: number(input.size, 60, 32, 140),
    width: number(input.width, 300, 150, 480),
    height: number(input.height, 270, 80, 560),
    label: typeof input.label === "string" ? input.label.trim().slice(0, 24) : undefined,
    html: typeof input.html === "string" ? input.html : undefined,
    icons: {
      chat: image(input.icons?.chat),
      story: image(input.icons?.story),
      image: image(input.icons?.image),
    },
  };
  if (JSON.stringify(spec).length > 1800000)
    throw Error("组件内容过大，请将图片和面板合计控制在 180 万字符以内");
  return spec;
}
export function widgetFor(o: ExtensionOwner) {
  const k = ownerKey(o),
    prefs = preferences(o);
  if (!prefs.enabled || paused.has(k)) return;
  if (o.kind === "plugin" && !plugins.has(k)) return;
  if (live.has(k)) return live.get(k);
  if (!prefs.auto) return;
  const spec =
    o.kind === "plugin" ? plugins.get(k)?.spec : read<WidgetSpec | undefined>("widget/" + k, undefined);
  if (spec) live.set(k, spec);
  return spec;
}
export function showWidget(o: ExtensionOwner, spec: WidgetSpec) {
  const k = ownerKey(o),
    prefs = preferences(o);
  if (!prefs.enabled) throw Error("请先在权限设置中允许悬浮显示");
  const next = normalize(spec);
  if (o.kind === "app" && prefs.auto) write("widget/" + k, next);
  paused.delete(k);
  live.set(k, next);
  changed();
}
export function hideWidget(o: ExtensionOwner) {
  const k = ownerKey(o);
  paused.add(k);
  changed();
}
export function hasWidget(o: ExtensionOwner) {
  const k = ownerKey(o);
  return (
    plugins.has(k) || live.has(k) || (o.kind === "app" && preferences(o).auto && !!read("widget/" + k, null))
  );
}
export function resumeWidget(o: ExtensionOwner) {
  const k = ownerKey(o);
  if (!preferences(o).enabled) return;
  paused.delete(k);
  const plugin = plugins.get(k);
  if (plugin) live.set(k, plugin.spec);
  changed();
}
export function registerPluginWidget(owner: ExtensionOwner, input: WidgetSpec) {
  if (!owner.permissions.includes("ui.floating")) throw Error("插件未声明 ui.floating");
  const k = ownerKey(owner),
    entry = { owner, spec: normalize(input) };
  plugins.set(k, entry);
  if (live.has(k)) live.set(k, entry.spec);
  changed();
  return () => {
    if (plugins.get(k) !== entry) return;
    plugins.delete(k);
    live.delete(k);
    changed();
  };
}
export function setPreferences(o: ExtensionOwner, change: Partial<FloatPrefs>) {
  const k = ownerKey(o),
    next = { ...preferences(o), ...change };
  if (!next.enabled) next.auto = false;
  if (o.kind === "app") {
    if (next.auto && live.has(k)) write("widget/" + k, live.get(k));
    if (!next.auto) write("widget/" + k, undefined);
  }
  write(k, next);
  if (!next.enabled) live.delete(k);
  if (change.enabled || change.auto) resumeWidget(o);
  else changed();
}
export function forgetExtension(kind: ExtensionKind, id: string) {
  const k = kind + ":" + id;
  live.delete(k);
  plugins.delete(k);
  paused.delete(k);
  for (const key of [k, "widget/" + k, "state/" + k]) {
    try {
      write(key, undefined);
    } catch {}
  }
  changed();
}
export function widgetState(o: ExtensionOwner) {
  return read<unknown>("state/" + ownerKey(o), null);
}
export function saveWidgetState(o: ExtensionOwner, value: unknown) {
  const json = JSON.stringify(value);
  if (!json || json.length > 32768) throw Error("悬浮组件进度最多保存 32768 个字符");
  write("state/" + ownerKey(o), JSON.parse(json));
}
export function permittedPage(prefs: FloatPrefs, page: string) {
  return (
    prefs.enabled &&
    (prefs.scope === "all" || (prefs.scope === "desktop" ? page === "desktop" : prefs.pages.includes(page)))
  );
}
