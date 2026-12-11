export type AgentPulseKind = "ask" | "done";

const DURATION_MS = { ask: 3_400, done: 2_800 };
/** Half the ring's thickness, in pixels. */
const REACH = 110;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const SHADES = [0.3, 0.6, 0.9];

interface Pulse {
  readonly x: number;
  readonly y: number;
  readonly durationMs: number;
  readonly color: string;
  startedAt: number | null;
}

/** The agent's planet in the galaxy, else its row in the sidebar, else the middle of the window. */
function pulseOrigin(threadKey: string) {
  const id = CSS.escape(threadKey);
  const source =
    document.querySelector(`[data-agent-star="${id}"]`) ??
    document.querySelector(`[data-thread-item="${id}"]`);
  const rect = source?.getBoundingClientRect();
  if (!rect) return { x: innerWidth / 2, y: innerHeight / 2 };
  return {
    x: Math.min(Math.max(rect.left + rect.width / 2, 0), innerWidth),
    y: Math.min(Math.max(rect.top + rect.height / 2, 0), innerHeight),
  };
}

/**
 * Draws rings of pixels over a theme's pixel backdrop, one for each pulse. It paints only while a
 * ring travels. A theme opts in with `--agent-pulse-cell`, the size of its backdrop's pixels; the
 * canvas carries that, and the ring colors, as computed styles.
 */
export function createAgentPulse(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  let pulses: Pulse[] = [];
  let frame = 0;

  const draw = (now: number) => {
    frame = 0;
    const { clientWidth: width, clientHeight: height } = canvas;
    const cell = Number.parseFloat(getComputedStyle(canvas).columnGap);
    pulses = pulses.filter((pulse) => now - (pulse.startedAt ??= now) < pulse.durationMs);
    if (!context || !canvas.isConnected || !(cell >= 1) || pulses.length === 0) {
      pulses = [];
      // Frees the bitmap.
      canvas.width = 0;
      return;
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.clearRect(0, 0, width, height);
    // The backdrop's pixels start at the window's bottom right, each with a 1px line before it.
    const columns = Math.ceil(width / cell);
    const left = width - columns * cell;
    const top = height - Math.ceil(height / cell) * cell;
    for (const pulse of pulses) {
      const progress = (now - pulse.startedAt!) / pulse.durationMs;
      const radius = (1 - (1 - progress) ** 2) * Math.hypot(width, height) * 0.8;
      const strength = Math.min(1, progress * 8) * (1 - progress) ** 1.2;
      context.fillStyle = pulse.color;
      for (let row = 0, y = top; y < height; row += 1, y += cell) {
        const dy = Math.abs(y - pulse.y);
        const outer = radius + REACH;
        if (dy >= outer) continue;
        const far = Math.sqrt(outer * outer - dy * dy);
        const inner = Math.max(radius - REACH, 0);
        const near = dy < inner ? Math.sqrt(inner * inner - dy * dy) : 0;
        const spans = [
          [pulse.x - far, pulse.x - near],
          [pulse.x + near, pulse.x + far],
        ] as const;
        for (const [from, to] of spans) {
          const first = Math.max(0, Math.floor((from - left) / cell));
          const last = Math.min(columns, Math.floor((to - left) / cell));
          for (let column = first; column < last; column += 1) {
            const x = left + column * cell;
            const distance = Math.abs(Math.hypot(x - pulse.x, dy) - radius);
            const level = (1 - distance / REACH) ** 2 * strength * 3.6;
            const shade = Math.floor(level + BAYER[(row % 4) * 4 + (column % 4)]! / 16) - 1;
            if (shade < 0) continue;
            context.globalAlpha = SHADES[Math.min(shade, 2)]!;
            context.fillRect(Math.round(x) + 1, Math.round(y) + 1, cell - 1, cell - 1);
          }
        }
      }
    }
    frame = requestAnimationFrame(draw);
  };

  return (kind: AgentPulseKind, threadKey: string) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const style = getComputedStyle(canvas);
    pulses.push({
      ...pulseOrigin(threadKey),
      durationMs: DURATION_MS[kind],
      color: kind === "ask" ? style.color : style.caretColor,
      // Set by the first frame, so a pulse waits for a hidden window to show.
      startedAt: null,
    });
    if (frame === 0) frame = requestAnimationFrame(draw);
  };
}
