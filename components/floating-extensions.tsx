"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ICONS } from "@/lib/desktop-config";
import type { InstalledCustomApp } from "@/lib/custom-app-types";
import { readActivity, setForeground, watchActivity } from "@/lib/runtime-activity";
import {
  activityFor,
  hasWidget,
  hideWidget,
  onFloatChange,
  ownerKey,
  permittedPage,
  preferences,
  registeredPlugins,
  resumeWidget,
  revision,
  saveWidgetState,
  setPreferences,
  widgetFor,
  widgetState,
  type ExtensionOwner,
  type FloatPrefs,
  type WidgetSpec,
} from "@/lib/floating-extensions";

const routes = [
  ["desktop", "桌面"],
  ...Object.entries(ICONS).map(([id, icon]) => [id, icon.label]),
  ["custom", "外部 APP"],
];
export function ExtensionPermissions({ owner }: { owner: ExtensionOwner }) {
  useSyncExternalStore(onFloatChange, revision, () => 0);
  const [error, setError] = useState("");
  const floating = owner.permissions.includes("ui.floating"),
    activity = owner.permissions.includes("activity.read");
  if (!floating && !activity) return null;
  const p = preferences(owner);
  function set(patch: Partial<FloatPrefs>) {
    try {
      setPreferences(owner, patch);
      setError("");
    } catch {
      setError("本机没有足够空间保存设置。");
    }
  }
  return (
    <div style={{ display: "grid", gap: 10, padding: "12px 16px", fontSize: 14, lineHeight: 1.5 }}>
      {floating && (
        <>
          <label>
            <input type="checkbox" checked={p.enabled} onChange={(e) => set({ enabled: e.target.checked })} />{" "}
            允许悬浮显示
          </label>
          {p.enabled && (
            <>
              <label>
                <input type="checkbox" checked={p.auto} onChange={(e) => set({ auto: e.target.checked })} />{" "}
                打开小手机时自动显示组件
              </label>
              <label>
                显示范围　
                <select
                  style={{ background: "transparent", color: "inherit", font: "inherit" }}
                  value={p.scope}
                  onChange={(e) => set({ scope: e.target.value as FloatPrefs["scope"] })}
                >
                  <option value="desktop">仅桌面</option>
                  <option value="all">全部页面</option>
                  <option value="selected">自定义</option>
                </select>
              </label>
              {p.scope === "selected" && (
                <div
                  style={{ display: "flex", flexWrap: "wrap", gap: 10, maxHeight: 150, overflowY: "auto" }}
                >
                  {routes.map(([id, label]) => (
                    <label key={id}>
                      <input
                        type="checkbox"
                        checked={p.pages.includes(id)}
                        onChange={(e) =>
                          set({
                            pages: e.target.checked ? [...p.pages, id] : p.pages.filter((v) => v !== id),
                          })
                        }
                      />{" "}
                      {label}
                    </label>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className="ui-btn ui-btn-outline"
                  disabled={!hasWidget(owner)}
                  type="button"
                  onClick={() => (widgetFor(owner) ? hideWidget(owner) : resumeWidget(owner))}
                >
                  {widgetFor(owner) ? "暂时隐藏" : "显示组件"}
                </button>
                <button
                  className="ui-btn ui-btn-outline"
                  type="button"
                  onClick={() => set({ x: undefined, y: undefined })}
                >
                  重置位置
                </button>
              </div>
              <small>
                {owner.kind === "app" ? "首次需在 APP 内显示组件。" : "仅运行中的插件可显示组件。"}
                可拖动，点按展开，长按暂时隐藏。
              </small>
            </>
          )}
        </>
      )}
      {activity && (
        <>
          <label>
            <input
              type="checkbox"
              checked={p.activity}
              onChange={(e) => set({ activity: e.target.checked })}
            />{" "}
            允许感知应用状态
          </label>
          <small>
            允许获取当前页面、聊天、剧情与生图任务的进度状态和耗时。此接口不提供正文、角色信息或密钥，不请求模型。
          </small>
        </>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

function WidgetPanel({
  owner,
  spec,
  onClose,
}: {
  owner: ExtensionOwner;
  spec: WidgetSpec;
  onClose: () => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const key = ownerKey(owner);
  function send(initial = false) {
    const state = preferences(owner).activity ? activityFor(owner) : null;
    ref.current?.contentWindow?.postMessage(
      { type: "phone.widget", activity: state, ...(initial ? { saved: widgetState(owner) } : {}) },
      "*",
    );
  }
  useEffect(() => {
    const events = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow || !widgetFor(owner)) return;
      if (e.data?.type === "widget.close") onClose();
      if (e.data?.type === "widget.save") {
        let ok = false;
        try {
          saveWidgetState(owner, e.data.value);
          ok = true;
        } catch {}
        ref.current.contentWindow?.postMessage({ type: "phone.saved", ok }, "*");
      }
    };
    window.addEventListener("message", events);
    return () => window.removeEventListener("message", events);
  }, [key, onClose]);
  const allowed = preferences(owner).activity;
  useEffect(() => {
    send();
    if (allowed) return watchActivity(() => send());
  }, [key, allowed]);
  // Self-contained document. This frame has no app bridge or host origin.
  const doc =
    `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'"><style>body{margin:0;font:14px system-ui}</style>` +
    spec.html;
  return (
    <div
      style={{
        pointerEvents: "auto",
        position: "absolute",
        top: "50%",
        left: "50%",
        transform: "translate(-50%,-50%)",
        width: spec.width,
        maxWidth: "95%",
        maxHeight: "90%",
        overflow: "hidden",
        background: "var(--c-card,#fff)",
        borderRadius: 18,
        boxShadow: "0 8px 32px #0003",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div style={{ display: "flex", padding: "6px 12px", alignItems: "center", gap: 12 }}>
        <strong style={{ flex: 1, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
          {owner.name}
        </strong>
        <button type="button" style={{ padding: 8, color: "inherit" }} onClick={onClose}>
          收起
        </button>
      </div>
      <iframe
        ref={ref}
        title={owner.name + " 悬浮面板"}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        onLoad={() => send(true)}
        style={{ border: 0, width: "100%", height: spec.height, minHeight: 0, background: "white" }}
        srcDoc={doc}
      />
    </div>
  );
}

function FloatingItem({ owner, spec, index }: { owner: ExtensionOwner; spec: WidgetSpec; index: number }) {
  const [open, expand] = useState(false);
  const [task, setTask] = useState<"story" | "chat" | "image">();
  const [failed, setFailed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
    id: number;
    moved: boolean;
    timer: number;
  } | null>(null);
  const p = preferences(owner),
    size = spec.size ?? 60;
  useEffect(() => {
    if (!p.activity) {
      setTask(undefined);
      return;
    }
    const update = () => setTask(readActivity().running.at(-1)?.kind);
    update();
    return watchActivity(update);
  }, [p.activity]);
  useEffect(
    () => () => {
      if (drag.current) clearTimeout(drag.current.timer);
    },
    [],
  );
  function limit(node: HTMLButtonElement, x: number, y: number) {
    const bounds = node.parentElement!;
    return {
      x: Math.max(0, Math.min(x, bounds.clientWidth - size)),
      y: Math.max(0, Math.min(y, bounds.clientHeight - size)),
    };
  }
  function move(node: HTMLButtonElement, x: number, y: number) {
    const pos = limit(node, x, y);
    node.style.left = pos.x + "px";
    node.style.top = pos.y + "px";
  }
  useLayoutEffect(() => {
    const node = button.current;
    if (!node) return;
    const place = () =>
      move(node, p.x ?? node.parentElement!.clientWidth - size - 12, p.y ?? 100 + index * (size + 6));
    place();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(place);
    observer.observe(node.parentElement!);
    return () => observer.disconnect();
  }, [p.x, p.y, size, index]);
  const img = (p.activity && task && spec.icons?.[task]) || spec.icon;
  useEffect(() => setFailed(false), [img]);
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={owner.name + " 悬浮组件"}
        aria-expanded={open}
        style={{
          position: "absolute",
          pointerEvents: "auto",
          touchAction: "none",
          userSelect: "none",
          border: 0,
          padding: 0,
          borderRadius: "50%",
          width: size,
          height: size,
          background: img && !failed ? "transparent" : "var(--c-card,#fff)",
          boxShadow: img && !failed ? "none" : "0 2px 12px #0002",
          color: "inherit",
        }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          if (e.detail === 0) expand((v) => !v);
        }}
        onPointerDown={(e) => {
          if (drag.current || !e.isPrimary || e.button !== 0) return;
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            left: e.currentTarget.offsetLeft,
            top: e.currentTarget.offsetTop,
            moved: false,
            timer: window.setTimeout(() => {
              drag.current = null;
              hideWidget(owner);
            }, 650),
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 6) return;
          d.moved = true;
          clearTimeout(d.timer);
          move(e.currentTarget, d.left + dx, d.top + dy);
        }}
        onLostPointerCapture={() => {
          if (drag.current) clearTimeout(drag.current.timer);
          drag.current = null;
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          clearTimeout(d.timer);
          drag.current = null;
          if (d.moved) {
            try {
              setPreferences(owner, { x: e.currentTarget.offsetLeft, y: e.currentTarget.offsetTop });
            } catch {}
          } else expand((v) => !v);
        }}
      >
        {img && !failed ? (
          <img
            src={img}
            alt=""
            draggable={false}
            onError={() => setFailed(true)}
            style={{ width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none" }}
          />
        ) : (
          (spec.label || owner.name).slice(0, 3)
        )}
        {open && !spec.html && (
          <span
            style={{
              position: "absolute",
              right: 0,
              bottom: "100%",
              padding: 6,
              borderRadius: 10,
              background: "var(--c-card,#fff)",
              width: 110,
              pointerEvents: "none",
            }}
          >
            {spec.label || owner.name}
          </span>
        )}
      </button>
      {open && spec.html && <WidgetPanel owner={owner} spec={spec} onClose={() => expand(false)} />}
    </>
  );
}

export function FloatingExtensions({ app, apps }: { app: string | null; apps: InstalledCustomApp[] }) {
  useSyncExternalStore(onFloatChange, revision, () => 0);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useLayoutEffect(() => {
    setForeground(app);
  }, [app]);
  if (!visible) return null;
  const owners: ExtensionOwner[] = [
    ...apps
      .filter((a) => a.permissions.includes("ui.floating"))
      .map((a) => ({ kind: "app" as const, id: a.id, name: a.name, permissions: a.permissions })),
    ...registeredPlugins(),
  ];
  if (!owners.length) return null;
  const items = owners.flatMap((owner) => {
    if (
      !permittedPage(
        preferences(owner),
        app?.startsWith("custom_app:")
          ? "custom"
          : app?.startsWith("mix_session:")
            ? "mixology"
            : app || "desktop",
      )
    )
      return [];
    const spec = widgetFor(owner);
    return spec ? [{ owner, spec }] : [];
  });
  if (!items.length) return null;
  return (
    <div
      data-ui="floating-extensions"
      style={{
        position: "absolute",
        inset: "env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)",
        zIndex: 9500,
        pointerEvents: "none",
        overflow: "hidden",
      }}
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {items.map(({ owner, spec }, i) => (
        <FloatingItem key={ownerKey(owner)} owner={owner} spec={spec} index={i} />
      ))}
    </div>
  );
}
