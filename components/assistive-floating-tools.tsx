"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowLeft, BookOpen, Check, Code2, FileText, FlaskConical, ImageIcon, Loader2, MessageCircle, RefreshCw, Wrench, X } from "lucide-react";
import { CHAT_APP_SETTINGS_UPDATED_EVENT, loadChatAppSettings, saveChatAppSettings, type ChatAppSettings, type ChatSession } from "@/lib/chat-storage";
import { getFloatingBindingSlot, isCombinedToolsEnabled, updateFloatingBinding, type FloatingBindingTarget } from "@/lib/floating-tools";
import { kvGet, kvSet } from "@/lib/kv-db";
import { getMascotContext, subscribeMascotContext, type MascotPageContext } from "@/lib/mascot-context";
import { OPEN_FLOATING_TOOL } from "@/lib/roleplay-discussion";
import { loadBindingConfig, saveBindingConfig } from "@/lib/settings-storage";
import type { LLMModelInfo } from "@/lib/llm-models-fetcher";
import { fetchLlmModels } from "@/lib/llm-models-fetcher";
import { testLlmConnection } from "@/lib/llm-tester";
import styles from "./floating-tools.module.css";

const BALL_SIZE = 54;
const SAFE_TOP = 48;
const EDGE_MARGIN = 12;

type Position = { x: number; y: number };
type EdgeSide = "left" | "right";
type DetailView = "worldbook" | "api";

type TargetInfo = {
  appId: string;
  appName: string;
  characterId?: string;
  characterName?: string;
};

export function AssistiveFloatingTools() {
  const [settings, setSettings] = useState(loadChatAppSettings);
  const enabled = settings.assistiveTouchEnabled ?? true;

  const [panelOpen, setPanelOpen] = useState(false);
  const [detail, setDetail] = useState<DetailView | null>(null);

  const [position, setPosition] = useState<Position>({ x: 12, y: 160 });
  const [isDragging, setIsDragging] = useState(false);
  const [isIdle, setIsIdle] = useState(false);
  const [dockEdge, setDockEdge] = useState<EdgeSide>("right");

  const [targetInfo, setTargetInfo] = useState<TargetInfo | null>(null);

  const [modelsMode, setModelsMode] = useState<"text" | "image">("text");
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsList, setModelsList] = useState<LLMModelInfo[]>([]);
  const [modelsError, setModelsError] = useState<string | null>(null);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    posX: number;
    posY: number;
    moved: boolean;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const idleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const sync = () => setSettings(loadChatAppSettings());
    window.addEventListener(CHAT_APP_SETTINGS_UPDATED_EVENT, sync);
    return () => window.removeEventListener(CHAT_APP_SETTINGS_UPDATED_EVENT, sync);
  }, []);

  const clampPosition = useCallback((x: number, y: number): Position => {
    const maxW = typeof window !== "undefined" ? window.innerWidth : 400;
    const maxH = typeof window !== "undefined" ? window.innerHeight : 800;
    return {
      x: Math.max(EDGE_MARGIN, Math.min(maxW - BALL_SIZE - EDGE_MARGIN, x)),
      y: Math.max(SAFE_TOP, Math.min(maxH - BALL_SIZE - EDGE_MARGIN, y)),
    };
  }, []);

  const snapToEdge = useCallback((pos: Position) => {
    const maxW = typeof window !== "undefined" ? window.innerWidth : 400;
    const isRight = pos.x + BALL_SIZE / 2 > maxW / 2;
    const side: EdgeSide = isRight ? "right" : "left";
    const snappedX = isRight ? maxW - BALL_SIZE - 2 : 2;
    setDockEdge(side);
    return { pos: { x: snappedX, y: pos.y }, side };
  }, []);

  const resetIdleTimer = useCallback(() => {
    setIsIdle(false);
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = window.setTimeout(() => {
      if (!panelOpen && !dragRef.current) {
        setIsIdle(true);
      }
    }, 2800);
  }, [panelOpen]);

  useLayoutEffect(() => {
    try {
      const saved = kvGet("ai_phone_assistive_ball_pos_v1");
      if (saved) {
        const parsed = JSON.parse(saved) as Position;
        const clamped = clampPosition(parsed.x, parsed.y);
        const { pos, side } = snapToEdge(clamped);
        setPosition(pos);
        setDockEdge(side);
      } else {
        const init = clampPosition((typeof window !== "undefined" ? window.innerWidth : 390) - BALL_SIZE - 2, 180);
        setPosition(init);
        setDockEdge("right");
      }
    } catch {
      // fallback default
    }
  }, [clampPosition, snapToEdge]);

  useEffect(() => {
    resetIdleTimer();
    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [resetIdleTimer]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    resetIdleTimer();
    const btn = e.currentTarget;
    btn.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      posX: position.x,
      posY: position.y,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 4) {
      drag.moved = true;
    }
    const next = clampPosition(drag.posX + dx, drag.posY + dy);
    setPosition(next);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);

    if (drag.moved) {
      const { pos, side } = snapToEdge(position);
      setPosition(pos);
      setDockEdge(side);
      kvSet("ai_phone_assistive_ball_pos_v1", JSON.stringify(pos));
    } else {
      setPanelOpen(prev => !prev);
      setDetail(null);
    }
    resetIdleTimer();
  };

  const loadModelsList = useCallback(async (mode: "text" | "image") => {
    setModelsLoading(true);
    setModelsError(null);
    try {
      const currentSettings = loadChatAppSettings();
      const res = await fetchLlmModels({
        baseUrl: mode === "text" ? currentSettings.llmBaseUrl : currentSettings.imageGenBaseUrl,
        apiKey: mode === "text" ? currentSettings.llmApiKey : currentSettings.imageGenApiKey,
      });
      if (res.ok) {
        setModelsList(res.models);
      } else {
        setModelsError(res.error || "获取模型列表失败");
      }
    } catch (err: any) {
      setModelsError(err.message || "请求发生未知错误");
    } finally {
      setModelsLoading(false);
    }
  }, []);

  const handleTestConnection = useCallback(async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const s = loadChatAppSettings();
      const res = await testLlmConnection({
        baseUrl: modelsMode === "text" ? s.llmBaseUrl : s.imageGenBaseUrl,
        apiKey: modelsMode === "text" ? s.llmApiKey : s.imageGenApiKey,
        model: modelsMode === "text" ? s.llmModel : s.imageGenModel,
      });
      setTestResult(res);
    } catch (err: any) {
      setTestResult({ ok: false, msg: err.message || "测试过程出错" });
    } finally {
      setTesting(false);
    }
  }, [modelsMode]);

  if (!enabled) return null;

  return (
    <div className={styles.layer} ref={containerRef}>
      <button
        type="button"
        className={styles.assist}
        style={{ transform: `translate3d(${position.x}px, ${position.y}px, 0)` }}
        data-dragging={isDragging ? "true" : undefined}
        data-idle={isIdle && !panelOpen ? "true" : undefined}
        data-edge={dockEdge}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        aria-label="辅助触控六宫格悬浮球"
      >
        <div className={styles.disc} />
      </button>

      {panelOpen && (
        <>
          <div className={styles.veil} onClick={() => setPanelOpen(false)} />
          <div
            className={styles.panel}
            style={{
              left: dockEdge === "left" ? Math.max(12, position.x) : "auto",
              right: dockEdge === "right" ? Math.max(12, (typeof window !== "undefined" ? window.innerWidth : 390) - position.x - BALL_SIZE) : "auto",
              top: Math.min(position.y, (typeof window !== "undefined" ? window.innerHeight : 600) - 340),
            }}
          >
            {detail === null ? (
              <>
                <div className={styles.header}>
                  <span>辅助触控工具</span>
                  <button type="button" onClick={() => setPanelOpen(false)}>
                    <X size={16} />
                  </button>
                </div>
                <div className={styles.tiles}>
                  <button
                    type="button"
                    onClick={() => {
                      setPanelOpen(false);
                      window.dispatchEvent(new CustomEvent(OPEN_FLOATING_TOOL, { detail: "prompt-viewer" }));
                    }}
                  >
                    <FileText className={styles.pink} />
                    <span>提示词</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDetail("api");
                      loadModelsList("text");
                    }}
                  >
                    <FlaskConical className={styles.cyan} />
                    <span>API 面板</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPanelOpen(false);
                      window.dispatchEvent(new CustomEvent("settings-navigate", { detail: { page: "worldbook" } }));
                    }}
                  >
                    <BookOpen className={styles.blue} />
                    <span>世界书</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPanelOpen(false);
                      const ctx = getMascotContext();
                      window.dispatchEvent(new CustomEvent(OPEN_FLOATING_TOOL, { detail: "discussion" }));
                    }}
                  >
                    <MessageCircle className={styles.green} />
                    <span>破壁聊天</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPanelOpen(false);
                      window.dispatchEvent(new CustomEvent("settings-navigate", { detail: { page: "toolbox" } }));
                    }}
                  >
                    <Wrench className={styles.amber} />
                    <span>工坊</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPanelOpen(false);
                      window.dispatchEvent(new CustomEvent(OPEN_FLOATING_TOOL, { detail: "quick-action" }));
                    }}
                  >
                    <Code2 className={styles.pink} />
                    <span>快捷入口</span>
                  </button>
                </div>
              </>
            ) : detail === "api" ? (
              <div className={styles.detail}>
                <div className={styles.header} style={{ padding: "8px 0" }}>
                  <button type="button" onClick={() => setDetail(null)}>
                    <ArrowLeft size={16} />
                  </button>
                  <span style={{ fontWeight: 600 }}>API 实时控制台</span>
                  <button type="button" onClick={() => setPanelOpen(false)}>
                    <X size={16} />
                  </button>
                </div>

                <div className={styles.subTabs}>
                  <button
                    type="button"
                    aria-pressed={modelsMode === "text"}
                    onClick={() => {
                      setModelsMode("text");
                      loadModelsList("text");
                    }}
                  >
                    <FlaskConical size={13} />
                    <span>文本对话</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={modelsMode === "image"}
                    onClick={() => {
                      setModelsMode("image");
                      loadModelsList("image");
                    }}
                  >
                    <ImageIcon size={13} />
                    <span>生图模型</span>
                  </button>
                </div>

                <div className={styles.modelBox}>
                  <div className={styles.modelSelectRow}>
                    <span>当前模型:</span>
                    <select
                      value={modelsMode === "text" ? (settings.llmModel || "") : (settings.imageGenModel || "")}
                      onChange={e => {
                        const val = e.target.value;
                        const patch = modelsMode === "text" ? { llmModel: val } : { imageGenModel: val };
                        const next = { ...settings, ...patch };
                        setSettings(next);
                        saveChatAppSettings(next);
                      }}
                    >
                      <option value="">{modelsMode === "text" ? (settings.llmModel || "选择模型") : (settings.imageGenModel || "选择模型")}</option>
                      {modelsList.map(m => (
                        <option key={m.id} value={m.id}>
                          {m.name || m.id}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.btnRow}>
                    <button type="button" disabled={modelsLoading} onClick={() => loadModelsList(modelsMode)}>
                      {modelsLoading ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                      <span>重新拉取</span>
                    </button>
                    <button type="button" disabled={testing} onClick={handleTestConnection}>
                      {testing ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                      <span>连通测试</span>
                    </button>
                  </div>

                  {modelsError && <p className={`${styles.statusText} ${styles.statusError}`}>{modelsError}</p>}
                  {testResult && (
                    <p className={`${styles.statusText} ${testResult.ok ? styles.statusSuccess : styles.statusError}`}>
                      {testResult.ok ? "✓ " : "✕ "}
                      {testResult.msg}
                    </p>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
