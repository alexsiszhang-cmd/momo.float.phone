import { getPerformanceSettings } from "./chat-storage";

// Each stream holds one pending callback and continues accumulating raw deltas
// immediately. Only display work is delayed. Completion/stop cancels both stages.
export function scheduleStreamPreview(paint: () => void): () => void {
  let frame: number | undefined;
  const timer = window.setTimeout(() => {
    frame = window.requestAnimationFrame(paint);
  }, getPerformanceSettings().lightweightStreaming ? 120 : 40);
  return () => {
    window.clearTimeout(timer);
    if (frame !== undefined) window.cancelAnimationFrame(frame);
  };
}
