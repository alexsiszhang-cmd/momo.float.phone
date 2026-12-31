"use client";
import { useLayoutEffect, type RefObject } from "react";
import { measureOverlayViewport } from "@/lib/overlay-viewport";

/** Only the part still covered after native scrolling / resizing needs compensation.
 * The textareas opt out of the Android shell lift via data-local-keyboard-viewport. */
export function useChatComposerViewport(ref: RefObject<HTMLElement | null>, enabled: boolean, compact = true) {
  useLayoutEffect(() => {
    const composer = ref.current, room = composer?.closest<HTMLElement>(".chat-room-wrapper");
    if (!enabled || !composer || !room) return;
    const input = composer.querySelector<HTMLTextAreaElement>("textarea.chat-input-textarea");
    const header = room.querySelector<HTMLElement>(":scope > .page-header");
    const viewport = window.visualViewport;
    let frame = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const setInset = (value: number) => {
      const next = Math.max(0, Math.round(value)) + "px";
      if (composer.style.getPropertyValue("--chat-composer-bottom") === next) return;
      composer.style.setProperty("--chat-composer-bottom", next);
      room.dispatchEvent(new Event("chat-composer-inset"));
    };
    const measure = () => {
      frame = 0;
      if (!compact && document.activeElement !== input) {
        setInset(0);
        return;
      }
      const visible = measureOverlayViewport(room);
      if (!visible || !visible.height) return;
      setInset(room.clientHeight - visible.top - visible.height);
      if (!compact) return;
      const scale = room.getBoundingClientRect().height / room.clientHeight || 1;
      const headerHeight = header ? header.getBoundingClientRect().height / scale : 0;
      const limit = Math.min(visible.height * .5, Math.max(0, visible.top + visible.height - headerHeight));
      const next = Math.round(limit) + "px";
      if (composer.style.getPropertyValue("--chat-composer-limit") !== next) composer.style.setProperty("--chat-composer-limit", next);
      if (headerHeight > 0) room.style.setProperty("--chat-composer-header-height", Math.round(headerHeight) + "px");
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(measure); };
    // Some keyboards change offsetTop after the last resize without a final scroll event.
    const sync = () => {
      schedule();
      clearTimeout(settle);
      settle = setTimeout(schedule, 450);
    };
    const onScroll = (event: Event) => {
      // Ignore the message list and textarea's own scroll events.
      if (!(event.target instanceof HTMLElement) || event.target.contains(room)) schedule();
    };
    const observer = compact && typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    for (let node: HTMLElement | null = room; node; node = node.parentElement) observer?.observe(node);
    if (header) observer?.observe(header);
    measure();
    input?.addEventListener("focus", sync);
    input?.addEventListener("blur", sync);
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    window.addEventListener("pageshow", sync);
    window.addEventListener("scroll", onScroll, true);
    viewport?.addEventListener("resize", sync);
    viewport?.addEventListener("scroll", sync);
    return () => {
      clearTimeout(settle);
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      input?.removeEventListener("focus", sync);
      input?.removeEventListener("blur", sync);
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("scroll", onScroll, true);
      viewport?.removeEventListener("resize", sync);
      viewport?.removeEventListener("scroll", sync);
      composer.style.removeProperty("--chat-composer-limit");
      composer.style.removeProperty("--chat-composer-bottom");
      room.style.removeProperty("--chat-composer-header-height");
    };
  }, [ref, enabled, compact]);
}
