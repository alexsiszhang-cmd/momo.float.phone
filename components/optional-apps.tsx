"use client";
import "@/styles/optional-apps.css";

import { useState, useSyncExternalStore } from "react";
import { ICONS } from "@/lib/desktop-config";
import { OPTIONAL_APPS, disabledApps, setAppInstalled, subscribeApps, type OptionalApp } from "@/lib/optional-apps";

const empty: ReadonlySet<OptionalApp> = new Set();
export function useDisabledApps() {
  return useSyncExternalStore(subscribeApps, disabledApps, () => empty);
}

const notes: Partial<Record<OptionalApp, string>> = {
  diary: "同时暂停日记定时任务",
  mixology: "同时收起桌面酒局快捷方式",
  music: "停止播放并关闭一起听入口",
  shopping: "包含购物中心和订单入口",
};

export function OptionalApps() {
  const off = useDisabledApps();
  const [confirm, setConfirm] = useState<OptionalApp | null>(null);
  const [notice, setNotice] = useState("");
  function update(id: OptionalApp, install: boolean) {
    try {
      setAppInstalled(id, install);
      setConfirm(null);
      setNotice(ICONS[id].label + (install ? "已装回" : "已卸载，数据已保留"));
    } catch {
      setNotice("无法保存，请检查浏览器是否允许本地存储。");
    }
  }
  return <details className="optional-apps">
    <summary>内置应用管理 <span>已安装 {OPTIONAL_APPS.length - off.size} / {OPTIONAL_APPS.length}</span></summary>
    <p>卸载会停用本机入口，保留数据和图标位置，装回后可继续使用。不会清理存储空间。请先等进行中的任务结束。</p>
    {OPTIONAL_APPS.map(id => {
      const removed = off.has(id);
      const name = ICONS[id].label;
      const asking = !removed && confirm === id;
      return <div key={id} className="optional-app-row">
        <div>{name}{notes[id] && <small>{notes[id]}</small>}</div>
        {asking && <button type="button" onClick={() => setConfirm(null)}>取消</button>}
        <button type="button" data-restore={removed} aria-label={(removed ? "装回" : asking ? "确认卸载" : "卸载") + name}
          onClick={() => {
            if (removed || asking) update(id, removed);
            else { setConfirm(id); setNotice(""); }
          }}>{removed ? "装回" : asking ? "确认卸载" : "卸载"}</button>
      </div>;
    })}
    {notice && <p role="status">{notice}</p>}
  </details>;
}
