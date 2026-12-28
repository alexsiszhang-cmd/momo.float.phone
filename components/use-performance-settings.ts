"use client";

import { useSyncExternalStore } from "react";
import { CHAT_APP_SETTINGS_UPDATED_EVENT, getPerformanceSettings } from "@/lib/chat-storage";

function subscribe(refresh: () => void) {
  window.addEventListener(CHAT_APP_SETTINGS_UPDATED_EVENT, refresh);
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.removeEventListener(CHAT_APP_SETTINGS_UPDATED_EVENT, refresh);
    window.removeEventListener("pageshow", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

export function usePerformanceSettings() {
  return useSyncExternalStore(subscribe, getPerformanceSettings, getPerformanceSettings);
}
