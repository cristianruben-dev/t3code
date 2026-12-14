import { useSyncExternalStore } from "react";

import type { GalaxyPalette, GalaxyPlace, GalaxyStatus } from "~/lib/agentGalaxy";

export interface MiniGalaxyInput {
  readonly planets: ReadonlyArray<{
    readonly key: string;
    readonly status: GalaxyStatus;
    readonly title: string;
  }>;
  /** The status strip, already translated. */
  readonly tallies: ReadonlyArray<{
    readonly tone: "needsYou" | "working" | "review";
    readonly text: string;
  }>;
  readonly idleText: string;
  readonly palette: GalaxyPalette;
  /** CSS colors for the names and the strip, from the theme in use. */
  readonly ink: {
    readonly attention: string;
    readonly working: string;
    readonly done: string;
    readonly text: string;
    readonly muted: string;
    readonly canvas: string;
  };
}

interface Session {
  readonly ready: Promise<void>;
  readonly update: (input: MiniGalaxyInput) => void;
  readonly stop: () => void;
}

interface FrameSink {
  readonly stream: MediaStream;
  /** Sends the canvas as the next frame of the stream. */
  readonly push: () => void;
  readonly stop: () => void;
}

interface TrackGenerator extends MediaStreamTrack {
  readonly writable: WritableStream<VideoFrame>;
}

const OUT_WIDTH = 960;
const OUT_HEIGHT = 600;
const STAGE_WIDTH = 640;
const STAGE_HEIGHT = 400;
const SCALE = OUT_WIDTH / STAGE_WIDTH;
const STRIP = 56;
const CALM_MS = 2_000;
const MIN_FRAME_MS = 30;
const PIP_TIMEOUT_MS = 4_000;
const MAX_NAME_WIDTH = 220;
const MAX_NAMES = 8;

const FIRST_FRAME = "#060a14";

// Owns its window outside React so it survives page changes, as the server preview's does.
let session: Session | null = null;
let latest: MiniGalaxyInput | null = null;
const listeners = new Set<() => void>();

const emit = () => {
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useMiniGalaxyOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => session !== null,
    () => false,
  );
}

function trackGenerator() {
  const host = globalThis as typeof globalThis & {
    MediaStreamTrackGenerator?: new (init: { kind: "video" }) => TrackGenerator;
  };
  return typeof VideoFrame === "function" ? host.MediaStreamTrackGenerator : undefined;
}

export function supportsMiniGalaxy(): boolean {
  if (typeof document === "undefined" || typeof Worker === "undefined") return false;
  if (!document.pictureInPictureEnabled) return false;
  if (typeof HTMLVideoElement.prototype.requestPictureInPicture !== "function") return false;
  return (
    trackGenerator() !== undefined ||
    typeof HTMLCanvasElement.prototype.captureStream === "function"
  );
}

/** Frames written by hand reach the window even while the page is hidden; a capture may stall. */
function createFrameSink(canvas: HTMLCanvasElement): FrameSink {
  const Generator = trackGenerator();
  if (Generator === undefined) {
    const stream = canvas.captureStream();
    // Every draw on the canvas emits a frame by itself.
    return {
      stream,
      push: () => undefined,
      stop: () => {
        for (const track of stream.getTracks()) track.stop();
      },
    };
  }
  const track = new Generator({ kind: "video" });
  const writer = track.writable.getWriter();
  let writing = false;
  return {
    stream: new MediaStream([track]),
    push: () => {
      if (writing) return;
      writing = true;
      const frame = new VideoFrame(canvas, { timestamp: Math.round(performance.now() * 1000) });
      void writer
        .write(frame)
        .catch(() => undefined)
        .finally(() => {
          frame.close();
          writing = false;
        });
    },
    stop: () => {
      track.stop();
      void writer.abort().catch(() => undefined);
    },
  };
}

function fitName(context: CanvasRenderingContext2D, title: string) {
  if (context.measureText(title).width <= MAX_NAME_WIDTH) return title;
  let end = title.length;
  while (end > 1 && context.measureText(`${title.slice(0, end)}…`).width > MAX_NAME_WIDTH) end -= 1;
  return `${title.slice(0, end).trimEnd()}…`;
}

function paintOverlay(
  context: CanvasRenderingContext2D,
  family: string,
  input: MiniGalaxyInput | null,
  places: readonly GalaxyPlace[],
) {
  const titles = new Map(input?.planets.map((planet) => [planet.key, planet.title]));
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.font = `600 16px ${family}`;
  context.lineJoin = "round";
  context.lineWidth = 4;
  const ink = input?.ink;
  const nameColor: Partial<Record<GalaxyStatus, string | undefined>> = {
    needsYou: ink?.attention,
    working: ink?.text,
  };
  let named = 0;
  for (const place of places) {
    const color = nameColor[place.status];
    const title = titles.get(place.key);
    if (color === undefined || title === undefined || named >= MAX_NAMES) continue;
    const y = (place.y + place.size) * SCALE + 18;
    if (y > OUT_HEIGHT - STRIP - 4) continue;
    const text = fitName(context, title);
    context.globalAlpha = 0.85;
    context.strokeStyle = ink?.canvas ?? FIRST_FRAME;
    context.strokeText(text, place.x * SCALE, y);
    context.globalAlpha = 1;
    context.fillStyle = color;
    context.fillText(text, place.x * SCALE, y);
    named += 1;
  }
  context.globalAlpha = 0.72;
  context.fillStyle = ink?.canvas ?? FIRST_FRAME;
  context.fillRect(0, OUT_HEIGHT - STRIP, OUT_WIDTH, STRIP);
  context.globalAlpha = 1;
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.font = `500 20px ${family}`;
  const middle = OUT_HEIGHT - STRIP / 2;
  if (input === null || input.tallies.length === 0) {
    context.fillStyle = ink?.muted ?? "#9fb0c8";
    context.fillText(input?.idleText ?? "", 24, middle);
    return;
  }
  const tallyColor = {
    needsYou: input.ink.attention,
    working: input.ink.working,
    review: input.ink.done,
  };
  let x = 24;
  for (const tally of input.tallies) {
    context.fillStyle = tallyColor[tally.tone];
    context.beginPath();
    context.arc(x + 6, middle, 6, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = input.ink.text;
    context.fillText(tally.text, x + 20, middle);
    x += 20 + context.measureText(tally.text).width + 28;
  }
}

function createSession(): Session {
  const stage = document.createElement("div");
  stage.inert = true;
  stage.setAttribute("aria-hidden", "true");
  stage.style.cssText = `position:fixed;top:0;left:-10000px;width:${STAGE_WIDTH}px;height:${STAGE_HEIGHT}px;pointer-events:none`;
  const galaxyCanvas = document.createElement("canvas");
  galaxyCanvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
  stage.append(galaxyCanvas);
  document.body.append(stage);

  const output = document.createElement("canvas");
  output.width = OUT_WIDTH;
  output.height = OUT_HEIGHT;
  const context = output.getContext("2d");
  const family = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  const sink = createFrameSink(output);
  // The first frame is in the stream before the window asks for it.
  if (context) {
    context.fillStyle = latest?.ink.canvas ?? FIRST_FRAME;
    context.fillRect(0, 0, OUT_WIDTH, OUT_HEIGHT);
  }
  sink.push();

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = sink.stream;
  video.style.cssText =
    "position:fixed;right:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.append(video);

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const worker = new Worker(new URL("./miniGalaxyTicker.worker.ts", import.meta.url), {
    type: "module",
  });
  let galaxy: Awaited<ReturnType<typeof loadGalaxy>> = null;
  let stopped = false;
  let dirty = true;
  let lastTick = 0;
  let lastFrame = 0;
  let current = latest;

  const compose = (places: readonly GalaxyPlace[]) => {
    const now = performance.now();
    if (!context || galaxyCanvas.width === 0 || now - lastFrame < MIN_FRAME_MS) return;
    lastFrame = now;
    context.drawImage(galaxyCanvas, 0, 0, OUT_WIDTH, OUT_HEIGHT);
    paintOverlay(context, family, current, places);
    sink.push();
  };
  const tick = () => {
    if (!galaxy) return;
    const now = performance.now();
    if (calm.matches && !dirty && now - lastTick < CALM_MS) return;
    dirty = false;
    lastTick = now;
    galaxy.tick();
  };
  const apply = () => {
    if (!galaxy || !current) return;
    galaxy.setPalette(current.palette);
    galaxy.setScene({
      planets: current.planets.map(({ key, status }) => ({ key, status })),
      links: [],
    });
    dirty = true;
    tick();
  };
  worker.addEventListener("message", tick);

  const onLeave = () => {
    if (session === handle) closeMiniGalaxy();
  };
  const stop = () => {
    stopped = true;
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker ports do not accept a target origin
    worker.postMessage("stop");
    worker.terminate();
    galaxy?.destroy();
    galaxy = null;
    video.removeEventListener("leavepictureinpicture", onLeave);
    if (document.pictureInPictureElement === video) {
      void document.exitPictureInPicture().catch(() => undefined);
    }
    sink.stop();
    video.srcObject = null;
    video.remove();
    stage.remove();
  };

  const engine = loadGalaxy(galaxyCanvas, compose).then((made) => {
    if (stopped) return;
    if (made === null) throw new Error("This window cannot draw the galaxy.");
    galaxy = made;
    apply();
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker ports do not accept a target origin
    worker.postMessage("start");
  });
  // Entering needs the user's click, so the window is asked for before anything else is awaited.
  const entered = (async () => {
    await video.play();
    if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error("The floating window got no frame.")),
          PIP_TIMEOUT_MS,
        );
        video.addEventListener(
          "loadedmetadata",
          () => {
            clearTimeout(timeout);
            resolve();
          },
          { once: true },
        );
      });
    }
    if (stopped) return;
    video.addEventListener("leavepictureinpicture", onLeave);
    await video.requestPictureInPicture();
  })();

  const handle: Session = {
    ready: Promise.all([entered, engine]).then(() => undefined),
    update: (input) => {
      current = input;
      apply();
    },
    stop,
  };
  return handle;
}

async function loadGalaxy(
  canvas: HTMLCanvasElement,
  onFrame: (places: readonly GalaxyPlace[]) => void,
) {
  const { createAgentGalaxy } = await import("~/lib/agentGalaxy");
  return createAgentGalaxy(canvas, { insets: { top: 4, bottom: STRIP / SCALE }, onFrame });
}

export function closeMiniGalaxy(): void {
  const current = session;
  session = null;
  current?.stop();
  emit();
}

export function setMiniGalaxyInput(input: MiniGalaxyInput): void {
  latest = input;
  session?.update(input);
}

/** Call it from the user's click: the floating window needs that activation. */
export async function openMiniGalaxy(): Promise<void> {
  if (session !== null) return;
  const created = createSession();
  session = created;
  emit();
  try {
    await created.ready;
  } catch (error) {
    if (session === created) closeMiniGalaxy();
    throw error;
  }
}
