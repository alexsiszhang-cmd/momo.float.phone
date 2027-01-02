"use client";

import { useState } from "react";
import { OptionalApps } from "../optional-apps";
import { FrameSample } from "./frame-sample";
import { usePerformanceSettings } from "../use-performance-settings";
import { Gauge, ChevronRight, HardDrive, Loader2, Sparkles, Sticker } from "lucide-react";
import { loadChatAppSettings, saveChatAppSettings } from "@/lib/chat-storage";
import { scanStorageSpace, type StorageCategoryStat } from "@/lib/storage-space";
import { formatBytes } from "@/lib/data-management/backup";

const options = [
  {
    key: "stickerSuggestionsEnabled",
    icon: Sticker,
    title: "表情包输入联想",
    description: "关闭后立即收起输入框上方的表情推荐，仍可手动选图，角色也能照常发表情包。",
  },
  {
    key: "chatScreenEffectsEnabled",
    icon: Sparkles,
    title: "聊天全屏特效",
    description: "收消息时画面卡顿，可关闭表情雨、烟花等全屏动画。掷骰子仍会显示点数。",
  },
  {
    key: "lightweightStreaming",
    icon: Gauge,
    title: "轻量显示模式",
    description: "聊天或剧情逐字显示时卡顿，可开启此项。分小段刷新，保留全文和原有生成设置。",
  },
] as const;

type Option = typeof options[number]["key"];

export function PerformanceSettings({ onOpenData }: { onOpenData: () => void }) {
  const settings = usePerformanceSettings();
  const [stats, setStats] = useState<StorageCategoryStat[] | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  function toggle(key: Option) {
    const latest = loadChatAppSettings();
    saveChatAppSettings({ ...latest, [key]: !settings[key] });
  }

  async function scan() {
    if (progress !== null) return;
    setProgress("正在统计本地文件…");
    setFailed(false);
    try {
      const rows = await scanStorageSpace(setProgress);
      setStats(rows.filter(row => row.bytes || row.count).sort((a, b) => b.bytes - a.bytes));
    } catch {
      setStats(null);
      setFailed(true);
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <section>
        <h3 className="settings-menu-section-title">聊天与剧情优化</h3>
        <div className="menu-group mt-2">
          {options.map(({ key, icon: Icon, title, description }) => {
            const enabled = settings[key];
            return (
              <button type="button" className="menu-item" key={key} role="switch" aria-checked={enabled}
                aria-label={title} aria-describedby={key + "-help"} onClick={() => toggle(key)}>
                <Icon size={20} className="shrink-0 text-[var(--c-icon)]" aria-hidden />
                <span className="menu-label-group">
                  <span className="menu-label">{title} · {enabled ? "已开启" : "已关闭"}</span>
                  <span className="menu-desc" id={key + "-help"}>{description}</span>
                </span>
                <span className="ui-toggle" data-ui="toggle" data-checked={enabled ? "" : undefined} aria-hidden>
                  <span className="ui-toggle-knob" />
                </span>
              </button>
            );
          })}
        </div>
        <p className="menu-group-desc">联想开关适用于所有私聊和群聊。键盘自身的候选词和表情由系统输入法控制。</p>
      </section>

      <OptionalApps />
      <FrameSample />

      <section>
        <h3 className="settings-menu-section-title">其他建议</h3>
        <div className="menu-group mt-2">
          <div className="menu-item data-readonly-item">
            <div className="menu-label-group">
              <span className="menu-label">滑动聊天记录不流畅</span>
              <span className="menu-desc">可在聊天的「全局美化预设」中试用经典模式，减少玻璃效果。</span>
            </div>
          </div>
          <div className="menu-item data-readonly-item">
            <div className="menu-label-group">
              <span className="menu-label">角色逐字回复时卡顿</span>
              <span className="menu-desc">可在该会话的聊天设置中关闭「线上流式生成」，等整段回复生成后再显示。</span>
            </div>
          </div>
        </div>
      </section>

      <section>
        <h3 className="settings-menu-section-title">本地存储</h3>
        <div className="menu-group mt-2">
          <button type="button" className="menu-item" disabled={progress !== null} onClick={scan}>
            <HardDrive size={20} className="shrink-0 text-[var(--c-icon)]" aria-hidden />
            <span className="menu-label-group">
              <span className="menu-label">{stats ? "重新扫描存储占用" : "查看存储占用"}</span>
              <span className="menu-desc" role="status">{progress ?? (failed ? "扫描未完成，点此重试" : stats
                ? (stats.length ? "已统计约 " + formatBytes(stats.reduce((sum, item) => sum + item.bytes, 0)) : "未发现可统计的文件")
                : "点击后在本机统计文件大小，不会删除内容。")}</span>
            </span>
            {progress !== null ? <Loader2 className="animate-spin" size={16} /> : <ChevronRight size={16} />}
          </button>
          {stats?.map(item => (
            <div className="menu-item data-readonly-item" key={item.id}>
              <span className="menu-label-group menu-label">{item.label}</span>
              <span className="menu-right">{formatBytes(item.bytes)}</span>
            </div>
          ))}
          <button type="button" className="menu-item" onClick={onOpenData} disabled={progress !== null}>
            <span className="menu-label-group">
              <span className="menu-label">前往数据管理</span>
              <span className="menu-desc">需要腾出空间时，请先备份，再按类别选择要清理的文件。</span>
            </span>
            <ChevronRight size={16} />
          </button>
        </div>
        <p className="menu-group-desc">清理文件不一定能缓解卡顿。建议保留聊天记录和角色记忆。</p>
      </section>
    </div>
  );
}
