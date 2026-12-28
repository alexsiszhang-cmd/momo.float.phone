"use client";

// 表情包搜索联想：输入时按名称模糊匹配本地表情包，横向列表浮在输入框正上方，
// 点击直接发送（复用 onSendSticker 的 sticker 消息通道），发送后由父组件清空输入。
// 数据源 = 内置表情包（sticker-data，emoji 兜底）+ 当前会话角色绑定的自定义贴纸包（IndexedDB 解析出 url）。

import { useLayoutEffect, useState } from "react";
import { STICKER_PACKS } from "@/lib/sticker-data";
import { loadStickerPacksForCharacters } from "@/lib/custom-sticker-storage";
import { getStickerAssetMap } from "@/lib/theme-storage";
import { getPerformanceSettings } from "@/lib/chat-storage";

export type StickerSearchItem = {
  key: string;
  name: string;
  /** 自定义贴纸解析出的图片地址（dataUrl / externalUrl） */
  url?: string;
  /** 内置表情的 emoji 兜底显示 */
  emoji?: string;
};

type StickerSearchSuggestProps = {
  /** 当前输入框的原始文本 */
  query: string;
  /** 会话相关的角色 id（单聊=[contactId]，群聊=participantIds） */
  characterIds: string[];
  /** 发送：与 ChatTextInputBar 的 onSendSticker 一致（name, url?） */
  onSend: (name: string, url?: string) => void;
  /** 关闭联想（发送后 / ESC / 失焦由父组件控制，这里只负责发送后收起） */
  onClose: () => void;
};

const DEBOUNCE_MS = 300;
const MAX_RESULTS = 12;

const builtins = STICKER_PACKS.flatMap(pack =>
  pack.stickers.map(({ name, emoji }) => ({ key: `builtin:${name}`, name, emoji })),
);

async function searchStickers(q: string, characterIds: string[]): Promise<StickerSearchItem[]> {
  // Rank names before touching image data. Later custom packs win duplicate
  // names, as in the original name → URL map.
  type Candidate = StickerSearchItem & { assetId?: string; rank: number };
  const matches = new Map<string, Candidate>();
  function add(item: StickerSearchItem, assetId?: string) {
    const name = item.name.toLowerCase();
    if (!name.includes(q)) return;
    matches.set(item.name, { ...item, assetId, rank: name === q ? 0 : name.startsWith(q) ? 1 : 2 });
  }
  for (const pack of loadStickerPacksForCharacters(characterIds)) {
    for (const sticker of pack.stickers) {
      add({ key: `custom:${pack.id}:${sticker.id}`, name: sticker.name, url: sticker.externalUrl }, sticker.assetId);
    }
  }
  for (const item of builtins) if (!matches.has(item.name)) add(item);
  const top = [...matches.values()]
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length)
    .slice(0, MAX_RESULTS);
  const ids = top.flatMap(item => item.assetId && !item.url ? [item.assetId] : []);
  const urls = ids.length ? await getStickerAssetMap(ids) : {};
  return top.map(item => ({ ...item, url: item.url || (item.assetId ? urls[item.assetId] : undefined) }));
}

export function StickerSearchSuggest({ query, characterIds, onSend, onClose }: StickerSearchSuggestProps) {
  const q = query.trim().toLowerCase();
  const scope = JSON.stringify(characterIds);
  const [results, setResults] = useState<StickerSearchItem[]>([]);
  useLayoutEffect(() => {
    setResults(previous => previous.length ? [] : previous);
    if (!q) return;
    let cancelled = false;
    const active = () => !cancelled && getPerformanceSettings().stickerSuggestionsEnabled;
    const timer = window.setTimeout(async () => {
      if (!active()) return;
      try {
        const items = await searchStickers(q, JSON.parse(scope));
        if (active()) setResults(items);
      } catch {
        // A damaged pack must not interrupt typing.
      }
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [q, scope]);

  if (!q || !results.length) return null;

  return (
    <div
      className="sticker-search-suggest"
      style={{ position: "absolute", left: 0, right: 0, bottom: "100%", zIndex: 60, marginBottom: 6 }}
      // 阻止 mousedown 默认行为：点击列表项时不触发 textarea 失焦，避免列表在 click 前被 blur 关掉
      onMouseDown={(event) => event.preventDefault()}
    >
      <div
        className="flex items-stretch gap-2 overflow-x-auto px-3 py-2.5 rounded-2xl hide-scrollbar"
        style={{
          background: "color-mix(in srgb, var(--c-card) 96%, transparent)",
          border: "1px solid var(--c-card-border)",
          boxShadow: "0 8px 28px rgba(0,0,0,0.12)",
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
          maxWidth: "100%",
        }}
      >
        {results.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              onSend(item.name, item.url);
              onClose();
            }}
            className="shrink-0 flex flex-col items-center gap-1 px-2.5 py-2 rounded-xl bg-transparent border-none cursor-pointer transition-transform active:scale-95"
            style={{ minWidth: 64 }}
            title={item.name}
          >
            <span className="w-14 h-14 flex items-center justify-center overflow-hidden">
              {item.url ? (
                <img src={item.url} alt={item.name} className="w-14 h-14 object-contain" draggable={false} />
              ) : item.emoji ? (
                <span className="text-[32px] leading-none">{item.emoji}</span>
              ) : (
                <span className="ts-11 text-[var(--c-text)] w-full text-center truncate">{item.name}</span>
              )}
            </span>
            <span className="ts-11 text-[var(--c-text)] opacity-75 max-w-[64px] truncate leading-tight">{item.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
