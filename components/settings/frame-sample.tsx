"use client";

import { useSyncExternalStore } from "react";
import { Activity } from "lucide-react";

// Keep only timing aggregates in this page. The user can leave settings to
// reproduce a slowdown. Hiding the page or reaching 30 seconds ends the sample.
const listeners = new Set<() => void>();
let stop: (() => void) | undefined;
let result = "";
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function snapshot() { return result; }
function publish(text: string) {
  result = text;
  listeners.forEach(listener => listener());
}

function start() {
  if (stop) return;
  let previous = performance.now(), worst = 0, gaps = 0, frames = 0;
  function tick(now: number) {
    const gap = Math.max(0, now - previous);
    previous = now;
    frames++;
    if (gap >= 100) gaps++;
    worst = Math.max(worst, gap);
    frame = requestAnimationFrame(tick);
  }
  function finish() {
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", finish);
    window.removeEventListener("pagehide", finish);
    stop = undefined;
    publish(frames ? `帧间隔达到 100 毫秒共 ${gaps} 次，最长 ${Math.round(worst)} 毫秒。点击重新检测。` : "未采集到画面，请再试一次。");
  }
  const timer = window.setTimeout(finish, 30000);
  let frame = requestAnimationFrame(tick);
  document.addEventListener("visibilitychange", finish);
  window.addEventListener("pagehide", finish);
  stop = finish;
  publish("请在小手机里打开聊天或剧情，复现卡顿后回到这里看结果。30 秒后自动结束。");
}

export function FrameSample() {
  const description = useSyncExternalStore(subscribe, snapshot, () => "");
  return (
    <section>
      <h3 className="settings-menu-section-title">流畅度检测</h3>
      <div className="menu-group mt-2">
        <button type="button" className="menu-item" onClick={() => stop ? stop() : start()}>
          <Activity size={20} aria-hidden className="shrink-0 text-[var(--c-icon)]" />
          <span className="menu-label-group">
            <span className="menu-label">{stop ? "结束检测" : "检测 30 秒"}</span>
            <span className="menu-desc" role="status">{description || "检测期间可以切换小手机里的应用。只统计画面刷新间隔，不读取聊天内容，不上传数据。"}</span>
          </span>
        </button>
      </div>
    </section>
  );
}
