// Never cancel native scrolling. Hold both follow-to-bottom and incremental
// layout through touch and iOS momentum, including the first frame before scroll.
export function watchStoryScroll(
  node: HTMLElement,
  pause: () => void,
  resume: () => void,
) {
  let held = false;
  let paused = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function start() {
    clearTimeout(timer);
    if (!paused) pause();
    paused = true;
  }
  function settle() {
    if (held || !paused) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      paused = false;
      resume();
    }, 150);
  }
  function touch() {
    held = true;
    start();
  }
  function release(e: TouchEvent) {
    held = e.touches.length > 0;
    settle();
  }
  function wheel() {
    start();
    settle();
  }
  const opts = { passive: true, capture: true };
  node.addEventListener("touchstart", touch, opts);
  node.addEventListener("touchend", release, opts);
  node.addEventListener("touchcancel", release, opts);
  node.addEventListener("wheel", wheel, opts);
  node.addEventListener("scroll", settle, opts);
  return () => {
    clearTimeout(timer);
    node.removeEventListener("touchstart", touch, true);
    node.removeEventListener("touchend", release, true);
    node.removeEventListener("touchcancel", release, true);
    node.removeEventListener("wheel", wheel, true);
    node.removeEventListener("scroll", settle, true);
  };
}
