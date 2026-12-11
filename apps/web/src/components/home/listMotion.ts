import { observeResize } from "~/lib/observeResize";

const KEY = "data-motion-key";
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

interface Spot {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Ref callback that animates what React does to the `data-motion-key` elements inside: one that
 * moves, also between lists, glides to its new place, and one that goes fades out. Entering is
 * left to `@starting-style`.
 */
export function listMotion(container: HTMLElement | null) {
  if (!container) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const running = new Set<Animation>();
  const measure = () => {
    const origin = container.getBoundingClientRect();
    return new Map(
      [...container.querySelectorAll<HTMLElement>(`[${KEY}]`)].map((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        const spot: Spot = { left: left - origin.left, top: top - origin.top, width, height };
        return [element.getAttribute(KEY)!, { element, spot }];
      }),
    );
  };
  let before = measure();

  const leave = (element: HTMLElement, spot: Spot, stays: (key: string) => boolean) => {
    element.removeAttribute(KEY);
    for (const inner of element.querySelectorAll<HTMLElement>(`[${KEY}]`)) {
      if (stays(inner.getAttribute(KEY)!)) inner.style.visibility = "hidden";
      inner.removeAttribute(KEY);
    }
    element.removeAttribute("id");
    for (const inner of element.querySelectorAll("[id]")) inner.removeAttribute("id");
    element.inert = true;
    Object.assign(element.style, {
      position: "absolute",
      margin: "0",
      left: `${spot.left}px`,
      top: `${spot.top}px`,
      width: `${spot.width}px`,
      height: `${spot.height}px`,
      pointerEvents: "none",
      animation: "none",
    });
    container.append(element);
    element
      .animate([{}, { opacity: 0, scale: 0.97 }], { duration: 180, easing: "ease-in" })
      .finished.catch(() => undefined)
      .finally(() => element.remove());
  };

  const observer = new MutationObserver((records) => {
    const keyed = (node: Node) =>
      node instanceof HTMLElement &&
      (node.hasAttribute(KEY) || node.querySelector(`[${KEY}]`) !== null);
    // Ticking timers rewrite text here every second.
    if (!records.some((r) => [...r.addedNodes, ...r.removedNodes].some(keyed))) return;
    for (const animation of running) animation.cancel();
    running.clear();
    const previous = before;
    const next = measure();
    before = next;
    if (reduced.matches) return;
    for (const { removedNodes } of records) {
      for (const node of removedNodes) {
        if (!(node instanceof HTMLElement) || node.isConnected) continue;
        const key = node.getAttribute(KEY);
        const spot = key === null ? undefined : previous.get(key)?.spot;
        if (key !== null && spot && !next.has(key)) leave(node, spot, (inner) => next.has(inner));
      }
    }
    // The leavers just appended are not a change to animate.
    observer.takeRecords();
    const shift = (element: HTMLElement) => {
      const key = element.getAttribute(KEY)!;
      const from = previous.get(key)?.spot;
      const to = next.get(key)?.spot;
      return from && to ? { x: from.left - to.left, y: from.top - to.top } : null;
    };
    for (const { element } of next.values()) {
      const own = shift(element);
      if (own === null) continue;
      // A keyed ancestor's own glide already carries this element.
      const parent = element.parentElement?.closest<HTMLElement>(`[${KEY}]`);
      const carried = parent && container.contains(parent) ? shift(parent) : null;
      const x = own.x - (carried?.x ?? 0);
      const y = own.y - (carried?.y ?? 0);
      if (Math.abs(x) < 1 && Math.abs(y) < 1) continue;
      const animation = element.animate(
        [{ translate: `${x}px ${y}px` }, { translate: "0px 0px" }],
        {
          duration: 380,
          easing: EASE,
        },
      );
      running.add(animation);
      animation.onfinish = () => running.delete(animation);
    }
  });
  observer.observe(container, { childList: true, subtree: true });
  const unobserveResize = observeResize(container, () => {
    if (running.size === 0) before = measure();
  });
  return () => {
    observer.disconnect();
    unobserveResize();
  };
}
