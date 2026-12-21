import { observeResize } from "./observeResize";
import {
  bodyMotion,
  galaxyLayout,
  orbitSlots,
  hashKey,
  labelSpot,
  moonSlots,
  placeLabels,
  type LabelBox,
  type LabelSide,
} from "./agentGalaxy.logic";
import * as shaders from "./agentGalaxy.shaders";
import {
  GALAXY_QUALITY,
  type GalaxyQuality,
  type GalaxyQualityProfile,
} from "./agentGalaxy.quality";

export type GalaxyStatus = "needsYou" | "working" | "failed" | "limited" | "done" | "idle";
export type GalaxyMoonTone = "attention" | "active" | "done" | "failed" | "stopped";

export interface GalaxyMoon {
  readonly key: string;
  readonly tone: GalaxyMoonTone;
}

/** A task the user finished: a star in the sky that stays for a while. */
export interface GalaxyTrophy {
  readonly key: string;
  readonly daysAgo: number;
}

export interface GalaxyPlanet {
  readonly key: string;
  readonly status: GalaxyStatus;
}

export interface GalaxyLink {
  readonly from: string;
  readonly to: string;
}

export interface GalaxyScene {
  readonly planets: readonly GalaxyPlanet[];
  /** Planets joined by a beam. */
  readonly links: readonly GalaxyLink[];
}

/** Where a planet is on the canvas, in CSS pixels. */
export interface GalaxyPlace {
  readonly key: string;
  readonly status: GalaxyStatus;
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

/** The elements that follow a planet: what can be pressed, and the text under it. */
export interface GalaxyElements {
  readonly hit: HTMLElement;
  readonly label: HTMLElement;
}

type Vec = readonly [number, number, number];
export type Rgb = Vec;

/** The colors the canvas paints with; the page derives them from the theme. */
export interface GalaxyPalette {
  readonly needsYou: Rgb;
  readonly working: Rgb;
  readonly done: Rgb;
  readonly failed: Rgb;
  readonly limited: Rgb;
  readonly idle: Rgb;
  readonly star: Rgb;
  readonly skyBase: Rgb;
  readonly skyGlow: Rgb;
  readonly dust: Rgb;
}

interface Moon {
  readonly key: string;
  tone: GalaxyMoonTone;
  readonly seed: number;
  /** Its place around the planet, which sets its orbit and holds until it is gone. */
  readonly slot: number;
  /** Its subagent left the list: it falls back into the planet. */
  leaving: boolean;
  grown: number;
  position: Vec;
  size: number;
}

interface Body {
  readonly key: string;
  status: GalaxyStatus;
  readonly seed: number;
  leaving: boolean;
  /** What it moves to; the current values ease to these. */
  orbit: number;
  slot: number;
  radius: number;
  size: number;
  at: { angle: number; radius: number; size: number; lean: number; lift: number };
  moons: Moon[];
  position: Vec;
  screen: { x: number; y: number; depth: number; size: number };
  /** Falls to 0 while the planet stands before the one the user looks at. */
  clear: number;
  /** Rises to 1 while the user points at it. */
  pointed: number;
  /** How full its agent's memory is; the sky over the planet follows. */
  haze: { now: number; goal: number };
  labelShown: boolean;
  labelSide: LabelSide;
  /** How far from the middle the label starts, in pixels. */
  labelReach: number;
}

/** Sparks that fly off a planet. */
interface Burst {
  readonly key: string;
  readonly startedAt: number;
}

interface Trophy extends GalaxyTrophy {
  /** From the rim of the galaxy outwards, 0 to 1. */
  readonly out: number;
  readonly angle: number;
  readonly height: number;
}

interface TrophyShape {
  readonly points: ReturnType<typeof createShape>;
  /** Where the stars of each day begin, and how many there are. */
  readonly days: readonly { readonly first: number; readonly count: number }[];
}

/** A finished planet's flight to its place in the sky. */
interface Comet {
  readonly from: Vec;
  readonly trophy: Trophy;
  readonly startedAt: number;
}

interface MoonElements extends GalaxyElements {
  readonly planet: string;
  /** Half the label's width, kept so the frame does not measure it. */
  half: number;
  shown: boolean;
  /** When the label last gave way, on the galaxy's clock. */
  hidAt: number;
}

interface Wave {
  /** Null for the sun. */
  readonly key: string | null;
  readonly color: Rgb;
  readonly startedAt: number;
}

/** What the hover reports while the pointer is on the sun. */
export const GALAXY_SUN_KEY = "galaxy:sun";

const DEFAULT_PALETTE: GalaxyPalette = {
  needsYou: [1, 0.68, 0.32],
  working: [0.36, 0.66, 1],
  done: [0.25, 0.86, 0.6],
  failed: [1, 0.34, 0.38],
  limited: [1, 0.68, 0.32],
  idle: [0.4, 0.47, 0.6],
  star: [0.75, 0.85, 1],
  skyBase: [0.024, 0.039, 0.075],
  skyGlow: [0.1, 0.27, 0.55],
  dust: [0.55, 0.68, 1],
};
const SUN_GOLD: Rgb = [1, 0.66, 0.34];
/** The share left at which the ring turns to the limited color. */
const SUN: Pick<Body, "position" | "at"> = {
  position: [0, 0, 0],
  at: { angle: 0, radius: 0, size: 1.1, lean: 0, lift: 0 },
};
const GOLD: Rgb = [1, 0.8, 0.42];
const MOON_STATUS: Record<GalaxyMoonTone, GalaxyStatus> = {
  attention: "needsYou",
  active: "working",
  done: "done",
  failed: "failed",
  stopped: "idle",
};
/** A planet with the lowest number keeps its label when two labels meet. */
const LABEL_RANK: Record<GalaxyStatus, number> = {
  needsYou: 1,
  failed: 2,
  limited: 2,
  working: 3,
  done: 4,
  idle: 9,
};

const WAVE_SECONDS = 3;
const BURST_SECONDS = 1.1;
const DIVE_MS = 460;
/**
 * How far round from the sun the camera looks at a planet in focus, in radians: past a quarter
 * turn, so the shot holds its day, its night with the cities, the lit edge, and the sun behind.
 */
const THREE_QUARTERS = 2.5;
/** How fast a planet in focus turns and its clouds drift: a film's slow motion. */
const SLOW_MOTION = 0.3;
/** Halvings of the blurred scene behind a planet in focus. */
const SOFT_LEVELS = 4;
const LENS = 2.75;
/** What a galaxy draws before anyone picks a quality: the original renderer. */
const ORIGINAL: GalaxyQualityProfile = { ...GALAXY_QUALITY.saver, pixelRatio: 1.5, frameMs: 30 };
const MAX_MOONS = 8;
/** The planet in focus and its moons, which stay sharp while the rest blurs; COMPOSE has as many. */
const FOCUS_CIRCLES = 1 + MAX_MOONS;
/** How much farther apart two moon labels must be for a hidden one to show, in pixels. */
const LABEL_SLACK = 24;
/** How long a moon label that gave way stays hidden, so crossing moons do not make it blink. */
const LABEL_REST_SECONDS = 1.2;
const ROCK = 4;
const MOON_KINDS = [ROCK, 1, 3, 5];
const MAX_SURFACES = 32;
/** How much each kind's painted height lifts its light and shade. */
const BUMP = [0.05, 0.09, 0, 0.05, 0.12, 0.05];
const MAX_TROPHIES = 300;
const TROPHY_DAYS = 30;
const COMET_SECONDS = 2.2;
/** What a star keeps of its spot: it turns with the points around it. */
const TROPHY_SPEED = 0.012;

const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normal = (a: Vec): Vec => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};
/** A point of a circle that leans by `lean`. */
const onCircle = (radius: number, angle: number, lean: number): Vec => {
  const x = Math.cos(angle) * radius;
  return [x * Math.cos(lean), x * Math.sin(lean), Math.sin(angle) * radius];
};
const turn = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

interface FrameLevel {
  buffer: WebGLFramebuffer;
  image: WebGLTexture;
  width: number;
  height: number;
}

interface Frames {
  readonly width: number;
  readonly height: number;
  readonly samples: number;
  /** Multisampled when the quality asks for it; otherwise the scene itself. */
  draw: WebGLFramebuffer;
  readonly scene: WebGLFramebuffer;
  readonly sceneImage: WebGLTexture;
  readonly levels: FrameLevel[];
  /** The halvings the scene blurs through behind a planet in focus. */
  readonly soft: FrameLevel[];
  readonly buffers: WebGLFramebuffer[];
  readonly stores: WebGLRenderbuffer[];
  readonly textures: WebGLTexture[];
}

interface Program {
  readonly program: WebGLProgram;
  readonly at: Record<string, WebGLUniformLocation | null>;
}

function createProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, shaders.HEAD + source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "a");
  gl.bindAttribLocation(program, 1, "b");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getProgramInfoLog(program) ?? "The galaxy's shader did not link.");
  }
  const at: Program["at"] = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i += 1) {
    const { name } = gl.getActiveUniform(program, i)!;
    at[name] = gl.getUniformLocation(program, name);
  }
  return { program, at };
}

function createShape(gl: WebGL2RenderingContext, data: number[], size: number, extra = 0) {
  const vertices = gl.createVertexArray();
  gl.bindVertexArray(vertices);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  const stride = (size + extra) * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, size, gl.FLOAT, false, stride, 0);
  if (extra > 0) {
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, extra, gl.FLOAT, false, stride, size * 4);
  }
  return { vertices, buffer, count: data.length / (size + extra) };
}

/** Everything the graphics card holds; made again when it loses its context. */
function createResources(gl: WebGL2RenderingContext) {
  let seed = 7;
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  const bell = () => (random() + random() + random() - 1.5) / 1.5;

  // Each point: radius, angle, height, speed; then red, green, blue, size.
  const spiral: number[] = [];
  for (let i = 0; i < 11_000; i += 1) {
    const r = 0.7 + random() ** 1.7 * 15.5;
    const stray = random() < 0.18 ? random() * Math.PI * 2 : 0;
    const arm = random() < 0.5 ? 0 : Math.PI;
    const angle = arm + Math.log(r + 0.6) * 2.35 + bell() * (0.3 + 0.35 / r) + stray;
    const warm = Math.max(0, 1 - r / 4.5);
    const light = (0.22 + random() * 0.62) * (1.15 - r / 19);
    const color =
      random() < 0.05 ? [1, 0.62, 0.25] : [0.3 + warm * 0.7, 0.55 + warm * 0.3, 1 - warm * 0.25];
    spiral.push(r / 16, angle, bell() * (0.18 + 0.9 * Math.exp(-r * 0.9)), 0.035);
    spiral.push(...color.map((part) => part * light), random() < 0.04 ? 3.4 : 1 + random() * 1.2);
  }
  const stars: number[] = [];
  for (let i = 0; i < 900; i += 1) {
    const light = 0.25 + random() * 0.6;
    stars.push(random(), random() * Math.PI * 2, bell(), 0);
    stars.push(light * 0.8, light * 0.9, light, 3 + random() * 4);
  }
  const belt: number[] = [];
  for (let i = 0; i < 1_500; i += 1) {
    const light = 0.14 + random() * 0.3;
    belt.push(bell(), random() * Math.PI * 2, bell() * 0.25, 0.012);
    belt.push(light * 0.75, light * 0.85, light, 1 + random() * 1.4);
  }
  const ribbon: number[] = [];
  for (let i = 0; i <= 180; i += 1) {
    const angle = (i / 180) * Math.PI * 2;
    ribbon.push(angle, -1, angle, 1);
  }
  const { BILLBOARD, NOISE } = shaders;
  return {
    sky: createProgram(gl, shaders.FULL_VERTEX, NOISE + shaders.SKY),
    cells: createProgram(gl, shaders.FULL_VERTEX, shaders.CELLS),
    points: createProgram(gl, shaders.POINTS_VERTEX, shaders.POINTS),
    planet: createProgram(gl, BILLBOARD, NOISE + shaders.PLANET),
    planetHd: createProgram(gl, BILLBOARD, shaders.HD + NOISE + shaders.PLANET),
    bright: createProgram(gl, shaders.FULL_VERTEX, shaders.BRIGHT),
    blurDown: createProgram(gl, shaders.FULL_VERTEX, shaders.BLUR_DOWN),
    blurUp: createProgram(gl, shaders.FULL_VERTEX, shaders.BLUR_UP),
    compose: createProgram(gl, shaders.FULL_VERTEX, shaders.COMPOSE),
    glow: createProgram(gl, BILLBOARD, shaders.GLOW),
    // Glows are tuned for a display that stops at white, so the light pass gets them that way.
    glowHd: createProgram(gl, BILLBOARD, shaders.HD + shaders.GLOW),
    ribbon: createProgram(gl, shaders.RIBBON_VERTEX, shaders.RIBBON),
    ring: createProgram(gl, shaders.RING_VERTEX, shaders.RING),
    ringHd: createProgram(gl, shaders.HD + shaders.RING_VERTEX, shaders.HD + shaders.RING),
    bake: createProgram(gl, shaders.FULL_VERTEX, NOISE + shaders.BAKE),
    bakeBuffer: gl.createFramebuffer(),
    beam: createProgram(gl, shaders.BEAM_VERTEX, shaders.BEAM),
    sparks: createProgram(gl, shaders.SPARKS_VERTEX, shaders.SPARKS),
    threads: createProgram(gl, shaders.POINTS_VERTEX, shaders.THREADS),
    comet: createProgram(gl, shaders.COMET_VERTEX, shaders.BEAM),
    quad: createShape(gl, [-1, -1, 1, -1, -1, 1, 1, 1], 2),
    full: createShape(gl, [-1, -1, 3, -1, -1, 3], 2),
    spiral: createShape(gl, spiral, 4, 4),
    stars: createShape(gl, stars, 4, 4),
    belt: createShape(gl, belt, 4, 4),
    band: createShape(gl, ribbon, 2),
    beads: createShape(gl, Array.from({ length: 64 }, (_, i) => [i / 64, 0]).flat(), 2),
    skyImage: gl.createTexture(),
    skyBuffer: gl.createFramebuffer(),
  };
}

/**
 * Draws the agents as planets that orbit, closest to the sun those that wait for the user. The
 * caller owns the elements over the planets; this moves them. It paints while the window shows, or
 * only on a change when the user asks for less motion. Null without WebGL 2.
 */
export function createAgentGalaxy(
  canvas: HTMLCanvasElement,
  options: {
    startAt?: number;
    /** Room for the controls over the sky; `left` is the card beside a planet in focus. */
    insets?: { top: number; bottom: number; left?: number };
    /** Runs right after each paint, while the canvas still holds it. */
    onFrame?: (planets: readonly GalaxyPlace[]) => void;
  } = {},
) {
  const context = canvas.getContext("webgl2", { antialias: true, alpha: false });
  if (context === null) return null;
  const gl = context;
  const stage = canvas.parentElement!;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const abort = new AbortController();
  const listen = { signal: abort.signal };

  let resources = createResources(gl);
  let lost = false;
  let frame = 0;
  let ticking = false;
  let last = 0;
  let time = options.startAt ?? 0;
  /** The orbits' own clock: it slows down while the user looks at one planet. */
  let orbitTime = time;
  /** Everything behind the planets keeps this clock, so it stands still with them. */
  let driftTime = time;
  let labelsAt = 0;
  let width = 0;
  /** Room for the controls over the sky. */
  const insets = { top: 0, bottom: 0, left: 0, ...options.insets };
  let height = 0;
  let focused: string | null = null;
  let hovered: string | null = null;
  let pressed: string | null = null;
  let diving = false;
  /** 1 while the planets move, 0 while the user points at one of them. */
  let flow = 1;
  /** Rises to 1 while one planet is in the spotlight. */
  let spotlight = 0;
  /** Rises to 1 while the user points at the sun. */
  let sunLook = 0;
  /** Rises to 1 while a planet is in focus: the rest blurs and time slows around it. */
  let cine = 0;
  /** The planet the camera films, kept while the blur fades after it. */
  let filmed: string | null = null;
  /** The camera's way to a planet, or back from one, at its own pace. */
  let flight: {
    from: { yaw: number; pitch: number; distance: number; target: Vec };
    startedAt: number;
    seconds: number;
    /** How far it pulls back halfway, as a share of its distance. */
    rise: number;
    /** From 0 at the start to 1 on arrival, eased. */
    eased: number;
  } | null = null;
  let palette = DEFAULT_PALETTE;
  let quality = ORIGINAL;
  const statusColor = (status: GalaxyStatus): Rgb => palette[status];
  const moonColor = (tone: GalaxyMoonTone): Rgb => palette[MOON_STATUS[tone]];
  let moonTime = time;
  let flaredAt = Number.NEGATIVE_INFINITY;
  let bursts: Burst[] = [];
  let lateScene: GalaxyScene | null = null;
  let card: HTMLElement | null = null;
  let cardSize = { width: 0, height: 0 };
  const hoverListeners = new Set<() => void>();
  /** The moon the user picked, which may not be in the sky, or not any more. */
  let pickedMoon: string | null = null;
  /** The picked moon while it is in the sky; without it the view is the planet's again. */
  let focusedMoon: string | null = null;
  let hoveredMoon: string | null = null;
  /** 1 while the moons move, 0 while the user looks at one of them. */
  let moonFlow = 1;
  let trophies: readonly Trophy[] = [];
  let trophyShape: TrophyShape | null = null;
  let comets: Comet[] = [];
  let links: readonly GalaxyLink[] = [];
  let layout = galaxyLayout({ counts: [], idle: 0 });
  let waves: Wave[] = [];
  let settling = 2;
  const bodies = new Map<string, Body>();
  const elements = new Map<string, GalaxyElements>();
  const moonLists = new Map<string, readonly GalaxyMoon[]>();
  const moonElements = new Map<string, MoonElements>();
  const hazes = new Map<string, number>();
  const labelSizes = new Map<string, { width: number; height: number }>();

  const camera = { yaw: 0.12, pitch: 0.52, distance: 0, target: [0, 0, 0] as Vec };
  const wanted = { yaw: 0.12, pitch: 0.52, zoom: 1 };
  let eye: Vec = [0, 0, 0];
  let right: Vec = [1, 0, 0];
  let up: Vec = [0, 1, 0];
  let forward: Vec = [0, 0, -1];
  let lensX = LENS;
  let pixelRatio = 1;

  function toScreen(point: Vec) {
    const view = add(point, eye, -1);
    const depth = dot(view, forward);
    return {
      x: (((dot(view, right) * lensX) / depth) * 0.5 + 0.5) * width,
      y: (0.5 - ((dot(view, up) * LENS) / depth) * 0.5) * height,
      depth,
      scale: (LENS / depth) * height * 0.5,
    };
  }

  function moveCamera(seconds: number) {
    const ease = calm.matches ? 1 : 1 - Math.exp(-seconds * (diving ? 6 : 3.2));
    const body = focused === null ? undefined : bodies.get(focused);
    const moon = body?.moons.find((option) => option.key === focusedMoon);
    if (drag === null && !calm.matches && !body) wanted.yaw += seconds * 0.012 * flow;
    // Low over the orbits, as a film shows a planet.
    const pitch = body ? Math.min(wanted.pitch, 0.22) : wanted.pitch;
    // Far enough for the whole system, whichever side of the window is the tight one.
    const reach = layout.reach;
    const fit = Math.max(
      reach * (Math.cos(pitch) + (Math.sin(pitch) * LENS) / 0.9),
      (reach * LENS * height) / Math.max(width, 1) / 0.86,
      16,
    );
    const near = moon ? Math.max(moon.size, 0.06) : body ? Math.max(body.at.size, 0.3) : 0;
    const distance = body ? near * (diving ? 1.3 : 8.4) : fit * wanted.zoom;
    // A planet in focus sits right of the middle, clear of the card on the left.
    const aside = body && !diving ? Math.min(insets.left, width * 0.4) / 2 : 0;
    const target = add(
      moon?.position ?? body?.position ?? [0, -reach * 0.07, 0],
      right,
      (-aside * 2 * distance) / (LENS * Math.max(height, 1)),
    );
    if (camera.distance === 0) camera.distance = calm.matches ? distance : distance * 1.6;
    if (flight && (diving || drag?.moved)) flight = null;
    if (flight) {
      const progress = clamp((time - flight.startedAt) / flight.seconds, 0, 1);
      const eased = progress ** 3 * (progress * (progress * 6 - 15) + 10);
      flight.eased = eased;
      const { from } = flight;
      camera.yaw = from.yaw + (wanted.yaw - from.yaw) * eased;
      camera.pitch = from.pitch + (pitch - from.pitch) * eased;
      // Through the distance at an even pace, and up and over when it goes from planet to planet.
      const hop = 1 + flight.rise * Math.sin(Math.PI * eased);
      camera.distance = from.distance * (distance / from.distance) ** eased * hop;
      camera.target = add(from.target, add(target, from.target, -1), eased);
      if (progress >= 1) flight = null;
    } else {
      camera.yaw += (wanted.yaw - camera.yaw) * Math.min(ease * 1.6, 1);
      camera.pitch += (pitch - camera.pitch) * ease;
      camera.distance += (distance - camera.distance) * ease;
      camera.target = add(camera.target, add(target, camera.target, -1), ease);
    }
    const level = Math.cos(camera.pitch);
    const out: Vec = [
      level * Math.sin(camera.yaw),
      Math.sin(camera.pitch),
      level * Math.cos(camera.yaw),
    ];
    eye = add(camera.target, out, camera.distance);
    forward = [-out[0], -out[1], -out[2]];
    right = normal(cross(forward, [0, 1, 0]));
    up = cross(right, forward);
    lensX = LENS / (width / height);
  }

  function moveBodies(seconds: number) {
    const ease = calm.matches ? 1 : 1 - Math.exp(-seconds * 2.4);
    const front = focused === null ? undefined : bodies.get(focused);
    for (const body of bodies.values()) {
      const orbit = layout.orbits[body.orbit];
      if (orbit && !body.leaving) {
        const goal = orbit.phase + orbitTime * orbit.speed + body.slot;
        body.at.angle += turn(goal - body.at.angle) * ease;
        body.at.lean += (orbit.lean - body.at.lean) * ease;
      }
      body.at.radius += (body.radius - body.at.radius) * ease;
      const point = hovered === body.key ? 1 : 0;
      const quick = calm.matches ? 1 : 1 - Math.exp(-seconds * 11);
      body.pointed += (point - body.pointed) * quick;
      const held = pressed === body.key ? 0.86 : 1;
      // The sun's flare lifts each planet as it passes.
      const flare = 0.35 * Math.exp(-(((time - flaredAt) * 9 - body.at.radius) ** 2) / 4);
      const size = body.leaving ? 0 : body.size * (1 + point * 0.12 + flare) * held;
      const pace = body.leaving || body.at.size < body.size * 0.7 ? ease : quick;
      body.at.size += (size - body.at.size) * pace;
      body.haze.now += (body.haze.goal - body.haze.now) * ease;
      if (body.leaving && body.at.size < 0.02) {
        bodies.delete(body.key);
        continue;
      }
      const { lift } = bodyMotion(body.seed, body.status === "idle");
      body.at.lift += (lift - body.at.lift) * ease;
      const spot = onCircle(body.at.radius, body.at.angle, body.at.lean);
      body.position = [spot[0], spot[1] + body.at.lift, spot[2]];
      const { x, y, depth, scale } = toScreen(body.position);
      body.screen = { x, y, depth, size: body.at.size * scale };
      const hides = front !== undefined && front !== body && depth < front.screen.depth + 1;
      body.clear += ((hides ? 0 : 1) - body.clear) * ease;
      if (body.moons.some((moon) => moon.leaving && (calm.matches || moon.grown <= 0))) {
        body.moons = body.moons.filter(
          (moon) => !moon.leaving || (!calm.matches && moon.grown > 0),
        );
        // Their places are free for the moons that did not fit.
        growMoons(body.key);
      }
      for (const moon of body.moons) {
        const change = seconds * (moon.leaving ? -1.2 : 0.8);
        moon.grown = calm.matches ? 1 : clamp(moon.grown + change, 0, 1);
        const grown = 1 - (1 - moon.grown) ** 3;
        const { radius, angle, lean } = moonOrbit(body, moon.slot, moonTime);
        moon.position = add(body.position, onCircle(radius * grown, angle, lean));
        const lit = moon.key === hoveredMoon ? 1.25 : 1;
        moon.size = body.at.size * 0.2 * grown * lit + 0.001;
      }
    }
  }

  function use(program: Program) {
    const { at } = program;
    gl.useProgram(program.program);
    gl.uniform3fv(at.uC ?? null, eye);
    gl.uniform3fv(at.uR ?? null, right);
    gl.uniform3fv(at.uU ?? null, up);
    gl.uniform3fv(at.uF ?? null, forward);
    gl.uniform2f(at.uP ?? null, lensX, LENS);
    gl.uniform1f(at.uT ?? null, driftTime);
    gl.uniform1f(at.uD ?? null, pixelRatio);
    return {
      float: (name: string, value: number) => gl.uniform1f(at[name] ?? null, value),
      int: (name: string, value: number) => gl.uniform1i(at[name] ?? null, value),
      vec: (name: string, value: Vec) => gl.uniform3fv(at[name] ?? null, value),
      vec2: (name: string, x: number, y: number) => gl.uniform2f(at[name] ?? null, x, y),
      vec4: (name: string, x: number, y: number, z: number, w: number) =>
        gl.uniform4f(at[name] ?? null, x, y, z, w),
      vec4s: (name: string, values: Float32Array) =>
        gl.uniform4fv(at[`${name}[0]`] ?? null, values),
    };
  }

  function resize() {
    pixelRatio = Math.min(devicePixelRatio || 1, quality.pixelRatio);
    const w = Math.round(width * pixelRatio);
    const h = Math.round(height * pixelRatio);
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
  }

  /** Each planet's surface, painted once into a cube texture: color, and height in alpha. */
  interface Surface {
    texture: WebGLTexture;
    kind: number;
    seed: number;
    size: number;
    face: number;
    used: number;
  }
  const surfaces = new Map<string, Surface>();
  let frameCount = 0;

  function freeSurfaces() {
    for (const surface of surfaces.values()) gl.deleteTexture(surface.texture);
    surfaces.clear();
  }

  /** The finest painted surface ready for a body, asking for the wanted size if it is missing. */
  function surfaceFor(kind: number, seed: number, size: number) {
    const key = `${kind}:${seed}:${size}`;
    let wanted = surfaces.get(key);
    if (wanted === undefined) {
      const made = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, made);
      gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.floor(Math.log2(size)) + 1, gl.RGBA8, size, size);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      wanted = { texture: made, kind, seed, size, face: 0, used: frameCount };
      surfaces.set(key, wanted);
    }
    wanted.used = frameCount;
    if (wanted.face === 6) return wanted;
    for (const other of [size / 2, size * 2, size / 4]) {
      const ready = surfaces.get(`${kind}:${seed}:${other}`);
      if (ready?.face === 6) {
        ready.used = frameCount;
        return ready;
      }
    }
    return null;
  }

  /** Paints a few faces each frame, so new planets fill in without a stutter. */
  function bakeSurfaces() {
    let budget = 3 * 256 * 256;
    let started = false;
    for (const surface of surfaces.values()) {
      while (surface.face < 6 && budget > 0) {
        if (!started) {
          started = true;
          gl.disable(gl.BLEND);
          gl.disable(gl.DEPTH_TEST);
          gl.bindFramebuffer(gl.FRAMEBUFFER, resources.bakeBuffer);
          gl.bindVertexArray(resources.full.vertices);
        }
        gl.framebufferTexture2D(
          gl.FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0,
          gl.TEXTURE_CUBE_MAP_POSITIVE_X + surface.face,
          surface.texture,
          0,
        );
        gl.viewport(0, 0, surface.size, surface.size);
        const set = use(resources.bake);
        set.int("uFace", surface.face);
        set.int("uK", surface.kind);
        set.float("uSeed", surface.seed);
        set.float("uN", surface.size);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        surface.face += 1;
        budget -= surface.size * surface.size;
        if (surface.face === 6) {
          gl.bindTexture(gl.TEXTURE_CUBE_MAP, surface.texture);
          gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
        }
      }
      if (budget <= 0) break;
    }
    // Forget the surfaces nobody has looked at for a while, oldest first.
    if (surfaces.size > MAX_SURFACES) {
      const old = [...surfaces.entries()]
        .filter(([, surface]) => surface.used < frameCount - 1)
        .sort((a, b) => a[1].used - b[1].used);
      for (const [key, surface] of old.slice(0, surfaces.size - MAX_SURFACES)) {
        gl.deleteTexture(surface.texture);
        surfaces.delete(key);
      }
    }
  }

  const baking = () => [...surfaces.values()].some((surface) => surface.face < 6);

  /** Where the scene draws before the light pass; null draws straight to the canvas. */
  let target: WebGLFramebuffer | null = null;
  let frames: Frames | null = null;
  const floatColor = gl.getExtension("EXT_color_buffer_float") !== null;

  function freeFrames() {
    if (frames === null) return;
    for (const buffer of frames.buffers) gl.deleteFramebuffer(buffer);
    for (const store of frames.stores) gl.deleteRenderbuffer(store);
    for (const texture of frames.textures) gl.deleteTexture(texture);
    frames = null;
  }

  function texture(w: number, h: number) {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      floatColor ? gl.RGBA16F : gl.RGBA8,
      w,
      h,
      0,
      gl.RGBA,
      floatColor ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
      null,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return made;
  }

  /** The scene, its multisampled twin, and the halvings the bloom blurs through. */
  function ensureFrames(): Frames {
    const w = canvas.width;
    const h = canvas.height;
    const levels = quality.bloomLevels;
    const most = floatColor
      ? Number(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)?.[0] ?? 0)
      : gl.getParameter(gl.MAX_SAMPLES);
    const samples = Math.min(quality.samples, most);
    if (frames?.width === w && frames.height === h && frames.levels.length === levels) {
      if (frames.samples === samples) return frames;
    }
    freeFrames();
    const made: Frames = {
      width: w,
      height: h,
      samples,
      draw: gl.createFramebuffer(),
      scene: gl.createFramebuffer(),
      sceneImage: texture(w, h),
      levels: [],
      soft: [],
      buffers: [],
      stores: [],
      textures: [],
    };
    made.buffers.push(made.draw, made.scene);
    made.textures.push(made.sceneImage);
    gl.bindFramebuffer(gl.FRAMEBUFFER, made.scene);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      made.sceneImage,
      0,
    );
    const depth = gl.createRenderbuffer();
    made.stores.push(depth);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    if (samples > 0) {
      const color = gl.createRenderbuffer();
      made.stores.push(color);
      gl.bindRenderbuffer(gl.RENDERBUFFER, color);
      gl.renderbufferStorageMultisample(
        gl.RENDERBUFFER,
        samples,
        floatColor ? gl.RGBA16F : gl.RGBA8,
        w,
        h,
      );
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, made.draw);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    } else {
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      gl.deleteFramebuffer(made.draw);
      made.buffers.shift();
      made.draw = made.scene;
    }
    const halve = (into: FrameLevel[], count: number) => {
      let lw = w;
      let lh = h;
      for (let i = 0; i < count; i += 1) {
        lw = Math.max(1, Math.ceil(lw / 2));
        lh = Math.max(1, Math.ceil(lh / 2));
        const image = texture(lw, lh);
        const buffer = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);
        into.push({ buffer, image, width: lw, height: lh });
        made.buffers.push(buffer);
        made.textures.push(image);
      }
    };
    halve(made.levels, levels);
    halve(made.soft, SOFT_LEVELS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    frames = made;
    return made;
  }

  function bindImage(unit: number, image: WebGLTexture) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, image);
  }

  /**
   * What stays sharp around the planet in focus: a circle on it, with its rings, and one on each
   * moon, in canvas pixels (middle, sharp radius, blurred radius). The rest of the frame blurs like
   * a photo's background. Null while nothing is in focus.
   */
  function focusArea(scale: number) {
    const body = filmed === null ? undefined : bodies.get(filmed);
    if (!body || cine < 0.01) return null;
    const { ringed } = bodyMotion(body.seed, body.status === "idle");
    const circles = new Float32Array(FOCUS_CIRCLES * 4);
    const sharpen = (index: number, x: number, y: number, radius: number, fade: number) => {
      const inner = Math.max(radius, 6) * scale;
      circles.set([x * scale, height * scale - y * scale, inner, inner + fade * scale], index * 4);
    };
    const { x, y, size } = body.screen;
    sharpen(0, x, y, size * (ringed ? 2 : 1.08), size * 0.3 + 12);
    body.moons.slice(0, FOCUS_CIRCLES - 1).forEach((moon, index) => {
      const spot = toScreen(moon.position);
      const radius = moon.size * spot.scale;
      sharpen(index + 1, spot.x, spot.y, radius * 1.2, radius + 8);
    });
    return { circles, amount: cine };
  }

  /** Blooms what shines past white, blurs what is out of focus, and rolls it into the canvas. */
  function finishFrame(made: Frames) {
    const { width: w, height: h } = made;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    if (made.draw !== made.scene) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, made.draw);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, made.scene);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    }
    gl.bindVertexArray(resources.full.vertices);
    const pass = (program: Program, from: WebGLTexture, to: FrameLevel) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.buffer);
      gl.viewport(0, 0, to.width, to.height);
      const set = use(program);
      bindImage(0, from);
      set.int("uSrc", 0);
      set.vec2("uSize", to.width, to.height);
      return set;
    };
    const { levels } = made;
    if (levels.length > 0) {
      pass(resources.bright, made.sceneImage, levels[0]!).float("uCut", 1.15);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (let i = 1; i < levels.length; i += 1) {
        pass(resources.blurDown, levels[i - 1]!.image, levels[i]!);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = levels.length - 2; i >= 0; i -= 1) {
        pass(resources.blurUp, levels[i + 1]!.image, levels[i]!);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.BLEND);
    }
    const focus = focusArea(w / Math.max(width, 1));
    const { soft } = made;
    if (focus !== null) {
      pass(resources.blurDown, made.sceneImage, soft[0]!);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (let i = 1; i < soft.length; i += 1) {
        pass(resources.blurDown, soft[i - 1]!.image, soft[i]!);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      for (let i = soft.length - 2; i >= 0; i -= 1) {
        pass(resources.blurUp, soft[i + 1]!.image, soft[i]!);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    const set = use(resources.compose);
    bindImage(0, made.sceneImage);
    bindImage(1, levels[0]?.image ?? made.sceneImage);
    bindImage(3, focus === null ? made.sceneImage : soft[0]!.image);
    set.int("uScene", 0);
    set.int("uBloom", 1);
    set.int("uSoft", 3);
    set.vec2("uSize", w, h);
    set.float("uGlow", levels.length > 0 ? 0.55 : 0);
    set.vec4s("uFocus", focus?.circles ?? new Float32Array(FOCUS_CIRCLES * 4));
    set.float("uDof", focus?.amount ?? 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** The sky is made of big pixels, so it is drawn small and then enlarged. */
  function drawSky() {
    const { sky, cells, full, skyImage, skyBuffer } = resources;
    const cell = Math.max(2, Math.round(4 * pixelRatio));
    const columns = Math.ceil(canvas.width / cell);
    const rows = Math.ceil(canvas.height / cell);
    gl.bindVertexArray(full.vertices);
    gl.bindTexture(gl.TEXTURE_2D, skyImage);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, columns, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, skyBuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, skyImage, 0);
    gl.viewport(0, 0, columns, rows);
    const set = use(sky);
    set.vec2("uV", columns, rows);
    set.vec("uSkyBase", palette.skyBase);
    set.vec("uSkyGlow", palette.skyGlow);
    const wave = waves.at(-1);
    const body = wave?.key == null ? undefined : bodies.get(wave.key);
    const source = wave?.key === null ? toScreen([0, 0, 0]) : body?.screen;
    if (wave && source) {
      const progress = (time - wave.startedAt) / WAVE_SECONDS;
      const scale = pixelRatio / cell;
      set.vec4(
        "uW",
        source.x * scale,
        (height - source.y) * scale,
        progress * columns * 1.05,
        (1 - progress) ** 2 * 1.1,
      );
      set.vec("uWc", wave.color);
    } else {
      set.vec4("uW", 0, 0, 0, 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const lines = use(cells);
    lines.int("uCell", cell);
    lines.vec("uSkyBase", palette.skyBase);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** What is not under the pointer steps back. */
  function lightOf(body: Body) {
    return 1 - 0.55 * spotlight * (1 - body.pointed);
  }

  /** Far to near, so a moon passes behind its planet and in front of it. */
  function drawSpheres() {
    const spheres: Array<{
      at: Vec;
      size: number;
      kind: number;
      spin: number;
      seed: number;
      tint: Rgb;
      tinted: number;
      haze: number;
      storm: number;
      alpha: number;
      light: number;
      bake: number;
      city: number;
      ringed: number;
      occluders: Array<{ at: Vec; size: number }>;
    }> = [];
    const bake = quality.enhanced ? quality.bake : 0;
    for (const body of bodies.values()) {
      const idle = body.status === "idle";
      const { kind, ringed } = bodyMotion(body.seed, idle);
      const moons = body.moons.map((moon) => ({ at: moon.position, size: moon.size }));
      spheres.push({
        at: body.position,
        size: body.at.size,
        kind,
        spin: driftTime * 0.12 + (body.seed % 63) / 10,
        seed: (body.seed >>> 5) % 41,
        tint: palette.failed,
        tinted: body.status === "failed" ? 0.5 : 0,
        haze: body.haze.now,
        storm: body.status === "failed" ? 1 : body.status === "limited" ? 0.55 : 0,
        alpha: body.clear,
        light: lightOf(body),
        bake: focused === body.key ? bake : bake / 2,
        city: body.status === "working" && (kind === 0 || kind === 5) ? 1 : 0,
        ringed: ringed ? 1 : 0,
        occluders: moons.slice(0, 4),
      });
      body.moons.forEach((moon, index) => {
        spheres.push({
          at: moon.position,
          size: moon.size,
          kind: MOON_KINDS[moon.seed % MOON_KINDS.length]!,
          spin: driftTime * 0.3 + moon.slot * 3,
          seed: (moon.seed >>> 5) % 41,
          tint: moonColor(moon.tone),
          tinted: focusedMoon === null ? 0.7 : 0.35,
          haze: 0,
          storm: moon.tone === "failed" ? 1 : 0,
          alpha: body.clear,
          light: lightOf(body),
          bake: Math.max(64, bake / 4),
          city: 0,
          ringed: 0,
          occluders: [
            { at: body.position, size: body.at.size },
            ...moons.filter((_, other) => other !== index),
          ].slice(0, 4),
        });
      });
    }
    const depth = (point: Vec) => dot(add(point, eye, -1), forward);
    const occluders = new Float32Array(16);
    const set = use(quality.enhanced ? resources.planetHd : resources.planet);
    gl.bindVertexArray(resources.quad.vertices);
    for (const sphere of spheres.sort((a, b) => depth(b.at) - depth(a.at))) {
      if (sphere.alpha < 0.02) continue;
      set.vec("uO", sphere.at);
      set.float("uS", sphere.size);
      set.int("uK", sphere.kind);
      set.float("uSp", sphere.spin);
      set.float("uSeed", sphere.seed);
      set.vec("uTint", sphere.tint);
      set.float("uTinted", sphere.tinted);
      set.float("uAlpha", sphere.alpha);
      set.float("uLight", sphere.light);
      set.float("uHaze", sphere.haze);
      set.float("uStorm", sphere.storm);
      if (bake > 0) {
        const surface = surfaceFor(sphere.kind, sphere.seed, sphere.bake);
        if (surface !== null) {
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_CUBE_MAP, surface.texture);
          gl.activeTexture(gl.TEXTURE0);
          set.int("uSurf", 2);
          set.float("uN", surface.size);
        }
        set.float("uBaked", surface === null ? 0 : 1);
        set.float("uBump", BUMP[sphere.kind] ?? 0);
        set.float("uCity", sphere.city);
        set.float("uRinged", sphere.ringed);
        occluders.fill(0);
        sphere.occluders.forEach((occluder, index) => {
          occluders.set([...occluder.at, occluder.size], index * 4);
        });
        set.vec4s("uOcc", occluders);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  function drawOrbits() {
    const { ribbon, band } = resources;
    const set = use(ribbon);
    gl.bindVertexArray(band.vertices);
    const thick = 0.032 * (camera.distance / 25);
    const draw = (
      at: Vec,
      shape: { radius: number; lean: number; thick: number },
      color: Rgb,
      trail: { from: number; light: number; base: number; gap?: number; length?: number },
    ) => {
      set.vec("uO", at);
      set.vec4("uQ", shape.radius, shape.thick, shape.lean, trail.from);
      set.vec("uG", color);
      set.vec("uB", [trail.base, trail.light, trail.gap ?? 0]);
      set.float("uL", trail.length ?? Math.PI * 2);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, band.count);
    };
    const target = hovered === null ? undefined : bodies.get(hovered);
    layout.orbits.forEach((orbit, index) => {
      if (orbit.belt) return;
      const color = orbit.group === 0 ? palette.needsYou : palette.working;
      const chosen = target?.orbit === index;
      const base = chosen ? 0.1 + 0.4 * spotlight : 0.1 - 0.05 * spotlight;
      draw([0, 0, 0], { ...orbit, thick }, color, { from: 0, light: 0, base });
    });
    for (const body of bodies.values()) {
      const orbit = layout.orbits[body.orbit];
      if (orbit && body.status === "working") {
        const shape = { radius: body.at.radius, lean: body.at.lean, thick };
        draw([0, 0, 0], shape, palette.working, {
          from: body.at.angle,
          light: 0.75 * lightOf(body),
          base: 0,
          gap: body.at.size / body.at.radius,
          length: (Math.PI * 2 - 0.01) / orbit.count - body.size / orbit.radius,
        });
      }
      for (const moon of body.moons) {
        const { radius, angle: from, lean } = moonOrbit(body, moon.slot, moonTime);
        const shape = { radius, lean, thick: 0.012 * Math.max(1, camera.distance / 14) };
        const light = 0.5 * moon.grown * body.clear;
        draw(body.position, shape, moonColor(moon.tone), { from, light, base: light * 0.12 });
      }
    }
  }

  function drawPoints() {
    const { points, spiral, stars, belt } = resources;
    const set = use(points);
    set.vec("uDust", palette.dust);
    const draw = (shape: typeof spiral, from: number, spread: number, rise: number, tint = 0.5) => {
      set.vec("uSc", [from, spread, rise]);
      set.float("uDustMix", tint);
      gl.bindVertexArray(shape.vertices);
      gl.drawArrays(gl.POINTS, 0, shape.count);
    };
    draw(spiral, 0, layout.reach * 1.05, 1);
    draw(stars, 55, 35, 60);
    if (layout.belt !== null) draw(belt, layout.belt, 1.1, 1);
    if (trophyShape === null) return;
    const { points: gold, days } = trophyShape;
    draw(gold, layout.reach * 1.06, layout.reach * 0.5, 1, 0);
    use(resources.threads).vec("uSc", [layout.reach * 1.06, layout.reach * 0.5, 1]);
    for (const { first, count } of days) gl.drawArrays(gl.LINE_STRIP, first, count);
  }

  function trophySpot({ out, angle, height: rise }: Trophy): Vec {
    const radius = layout.reach * (1.06 + out * 0.5);
    const turned = angle + driftTime * TROPHY_SPEED;
    return [Math.cos(turned) * radius, rise, Math.sin(turned) * radius];
  }

  function drawComets() {
    const set = use(resources.comet);
    gl.bindVertexArray(resources.beads.vertices);
    for (const comet of comets) {
      set.vec("uA", comet.from);
      set.vec("uZ", trophySpot(comet.trophy));
      set.float("uB", (time - comet.startedAt) / COMET_SECONDS);
      gl.drawArrays(gl.POINTS, 0, resources.beads.count);
    }
  }

  /** The stars of one day hang together, and a thin line joins them. */
  function setTrophies(list: readonly GalaxyTrophy[]) {
    const known = new Set(trophies.map((trophy) => trophy.key));
    const firstTime = trophyShape === null;
    trophies = list.slice(-MAX_TROPHIES).map(({ key, daysAgo }) => {
      const seed = hashKey(key);
      const stray = ((seed % 97) / 97 - 0.5) * 2;
      return {
        key,
        daysAgo,
        out: ((seed >>> 7) % 89) / 89,
        angle: (daysAgo / TROPHY_DAYS) * Math.PI * 2 + stray * 0.075,
        height: (((seed >>> 13) % 83) / 83 - 0.4) * 2.4,
      };
    });
    const sorted = trophies.toSorted((a, b) => a.daysAgo - b.daysAgo || a.angle - b.angle);
    const days: Array<{ first: number; count: number }> = [];
    sorted.forEach((trophy, index) => {
      const day = days.at(-1);
      if (day && sorted[day.first]!.daysAgo === trophy.daysAgo) day.count += 1;
      else days.push({ first: index, count: 1 });
    });
    const data = sorted.flatMap(({ out, angle, height: rise, daysAgo }) => {
      const light = 1.5 - (daysAgo / TROPHY_DAYS) * 0.6;
      const color = GOLD.map((part) => part * light);
      return [out, angle, rise, TROPHY_SPEED, ...color, daysAgo === 0 ? 20 : 13];
    });
    if (trophyShape) {
      gl.deleteVertexArray(trophyShape.points.vertices);
      gl.deleteBuffer(trophyShape.points.buffer);
    }
    trophyShape = { points: createShape(gl, data, 4, 4), days };
    if (!firstTime && !calm.matches) {
      for (const trophy of trophies) {
        if (known.has(trophy.key)) continue;
        const from = bodies.get(trophy.key)?.position ?? [0, 0, 0];
        comets.push({ from, trophy, startedAt: time });
      }
    }
    paint(2);
  }

  function drawLinks() {
    const set = use(resources.beam);
    gl.bindVertexArray(resources.beads.vertices);
    for (const link of links) {
      const from = bodies.get(link.from);
      const to = bodies.get(link.to);
      if (!from || !to) continue;
      set.vec("uA", from.position);
      set.vec("uZ", to.position);
      gl.drawArrays(gl.POINTS, 0, resources.beads.count);
    }
  }

  function glows() {
    const set = use(quality.enhanced ? resources.glowHd : resources.glow);
    gl.bindVertexArray(resources.quad.vertices);
    return (at: Vec, size: number, color: Rgb, light: number, mode: number) => {
      set.vec("uO", at);
      set.float("uS", size);
      set.vec("uG", color);
      set.float("uB", light);
      set.int("uM", mode);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
  }

  /** Under the planets, so their edges stay clean. */
  function drawHalos() {
    const draw = glows();
    for (const body of bodies.values()) {
      if (body.status === "idle") continue;
      const beat = body.status === "needsYou" ? 1.05 + 0.4 * Math.sin(time * 3.2) : 0.5;
      const light = (body.key === focused ? beat * 0.45 : beat) * body.clear * lightOf(body);
      draw(body.position, body.at.size * 2.35, statusColor(body.status), light, 1);
    }
  }

  function drawGlows() {
    const draw = glows();
    const flash =
      1 - 0.5 * spotlight + 0.3 * sunLook + 0.9 * Math.exp(-Math.max(time - flaredAt, 0) * 2.2);
    draw([0, 0, 0], 3.5, SUN_GOLD, flash * (0.85 + 0.06 * Math.sin(time * 1.4)), 3);
    draw([0, 0, 0], 9, palette.skyGlow, 0.22, 0);
    gl.disable(gl.DEPTH_TEST);
    for (const body of bodies.values()) {
      if (body.pointed < 0.02 || body.key === focused) continue;
      const color = body.status === "idle" ? palette.star : statusColor(body.status);
      const least = (17 * body.at.size) / Math.max(body.screen.size, 1);
      const size = Math.max(body.at.size, least) * (2.6 - 0.9 * body.pointed);
      draw(body.position, size, color, body.pointed, 4);
    }
    const front = focused === null ? undefined : bodies.get(focused);
    for (const moon of front?.moons ?? []) {
      if (moon.key !== hoveredMoon || moon.key === focusedMoon) continue;
      draw(moon.position, moon.size * 2, moonColor(moon.tone), 0.9, 4);
    }
    for (const comet of comets) {
      const landed = (time - comet.startedAt) / COMET_SECONDS - 0.75;
      if (landed < 0) continue;
      draw(trophySpot(comet.trophy), 1.6, GOLD, Math.max(0, 1 - landed * 4) * 1.6, 0);
    }
    for (const wave of waves) {
      const body = wave.key === null ? SUN : bodies.get(wave.key);
      if (!body) continue;
      const progress = (time - wave.startedAt) / WAVE_SECONDS;
      const spread = 1 - (1 - progress) ** 3;
      const reach = wave.key === null ? 14 : wave.key === focused ? 2.6 : 8;
      const size = body.at.size * (1.2 + spread * reach);
      draw(body.position, size, wave.color, (1 - progress) ** 2 * 0.55, 2);
    }
  }

  function drawBursts() {
    const set = use(resources.sparks);
    gl.bindVertexArray(resources.beads.vertices);
    for (const burst of bursts) {
      const body = bodies.get(burst.key);
      if (!body) continue;
      set.vec("uO", body.position);
      set.float("uS", body.at.size);
      set.vec("uG", body.status === "idle" ? palette.star : statusColor(body.status));
      set.float("uB", (time - burst.startedAt) / BURST_SECONDS);
      gl.drawArrays(gl.POINTS, 0, resources.beads.count);
    }
  }

  function moveElements(now: number) {
    if (now - labelsAt > 150 || settling > 0) {
      labelsAt = now;
      const boxes: LabelBox[] = [];
      for (const body of bodies.values()) {
        const size = labelSizes.get(body.key);
        if (!size || body.leaving) continue;
        const pointed = body.key === hovered;
        // The card of the planet under the pointer names it.
        if (focused !== null || body.status === "idle" || pointed) continue;
        const ringed = bodyMotion(body.seed, false).ringed;
        body.labelReach = body.screen.size * (ringed ? 1.35 : 1);
        boxes.push({
          key: body.key,
          ...body.screen,
          size: body.labelReach,
          ...size,
          rank: LABEL_RANK[body.status],
          must: body.status === "needsYou",
          side: body.labelShown ? body.labelSide : null,
        });
      }
      const sun = toScreen([0, 0, 0]);
      const planets = [...bodies.values()]
        .filter((body) => body.status !== "idle")
        .map(({ key, screen }) => ({ key, ...screen }));
      const placed = placeLabels(
        boxes,
        planets,
        { x: sun.x, y: sun.y, size: sun.scale * 1.2 },
        { width, top: insets.top, bottom: height - insets.bottom },
      );
      for (const body of bodies.values()) {
        const side = placed.get(body.key);
        body.labelShown = side !== undefined;
        if (side) body.labelSide = side;
      }
    }
    for (const body of bodies.values()) {
      const element = elements.get(body.key);
      if (!element) continue;
      const { x, y, depth, size } = body.screen;
      const reachable =
        (focused === null || (focused === body.key && focusedMoon === null)) &&
        !diving &&
        depth > 1 &&
        !body.leaving;
      const radius = Math.max(size + 5, 18);
      element.hit.style.transform = `translate(${x}px, ${y}px) scale(${radius / 50})`;
      element.hit.style.zIndex = String(Math.round(400 - depth * 4));
      element.hit.style.visibility = reachable ? "visible" : "hidden";
      const label = labelSizes.get(body.key);
      if (!label) continue;
      const { left, top } = labelSpot(
        { x, y, size: body.labelReach, ...label },
        body.labelSide,
        width,
      );
      element.label.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
      element.label.style.opacity =
        body.labelShown && reachable ? String(1 - 0.65 * spotlight) : "0";
    }
    moveCard();
    moveMoonElements();
  }

  function moveMoonElements() {
    const taken: Array<{ x: number; y: number; half: number }> = [];
    // A label that shows keeps its room before a hidden one asks for it.
    const order = [...moonElements].sort(([, a], [, b]) => Number(b.shown) - Number(a.shown));
    for (const [key, held] of order) {
      const { planet, hit, label, half } = held;
      const body = planet === focused ? bodies.get(planet) : undefined;
      const moon = body?.moons.find((option) => option.key === key);
      const spot = moon && toScreen(moon.position);
      const behind =
        body &&
        spot &&
        spot.depth > body.screen.depth &&
        Math.hypot(spot.x - body.screen.x, spot.y - body.screen.y) < body.screen.size * 0.95;
      const reachable =
        moon && !moon.leaving && spot && spot.depth > 0.3 && !behind && !diving && moon.grown > 0.5;
      hit.style.visibility = reachable && focusedMoon !== key ? "visible" : "hidden";
      if (!reachable) {
        if (held.shown) held.hidAt = time;
        held.shown = false;
        label.style.opacity = "0";
        continue;
      }
      const size = moon.size * spot.scale;
      hit.style.transform = `translate(${spot.x}px, ${spot.y}px) scale(${Math.max(size + 6, 16) / 50})`;
      const x = spot.x;
      const y = spot.y + size + 8;
      const slack = held.shown ? 0 : LABEL_SLACK;
      const meets = taken.some(
        (other) =>
          Math.abs(other.y - y) < 34 + slack && Math.abs(other.x - x) < other.half + half + slack,
      );
      const rests = !calm.matches && time - held.hidAt < LABEL_REST_SECONDS;
      const shown = focusedMoon === null && ((!meets && !rests) || hoveredMoon === key);
      if (held.shown && !shown) held.hidAt = time;
      held.shown = shown;
      if (shown) taken.push({ x, y, half });
      label.style.opacity = shown ? "1" : "0";
      label.style.transform = `translate(${Math.round(x - half)}px, ${Math.round(y)}px)`;
    }
  }

  /** Beside the planet or the sun under the pointer, on the side with room. */
  function moveCard() {
    if (!card || hovered === null) return;
    let x: number, y: number, reach: number;
    if (hovered === GALAXY_SUN_KEY) {
      const sun = toScreen([0, 0, 0]);
      ({ x, y } = sun);
      reach = Math.max(sun.scale * 0.9, 22) + 14;
    } else {
      const body = bodies.get(hovered);
      if (!body) return;
      ({ x, y } = body.screen);
      const ringed = bodyMotion(body.seed, body.status === "idle").ringed;
      reach = Math.max(body.screen.size, 17) * (ringed ? 2 : 1.75) + 14;
    }
    const onRight = x + reach + cardSize.width + 8 <= width;
    const onLeft = x - reach - cardSize.width >= 8;
    const left = onRight ? x + reach : x - reach - cardSize.width;
    const fits = onRight || onLeft;
    const goal = fits ? y - cardSize.height / 2 : y + reach;
    const most = Math.max(height - insets.bottom - cardSize.height, 8);
    const top = !fits && goal > most ? y - reach - cardSize.height : goal;
    const inWidth = clamp(left, 8, Math.max(width - cardSize.width - 8, 8));
    const inHeight = clamp(top, 8, most);
    card.dataset.side = fits ? (onRight ? "right" : "left") : "none";
    card.style.setProperty("--card-anchor", `${Math.round(y - inHeight)}px`);
    card.style.transform = `translate(${Math.round(inWidth)}px, ${Math.round(inHeight)}px)`;
  }

  function draw(now: number) {
    frame = 0;
    if (lost || (document.hidden && !ticking) || width === 0 || height === 0) return;
    // Motion that nobody steers does not need every frame of the display.
    const steered = drag !== null || flight !== null;
    if (!calm.matches && !steered && settling <= 0 && now - last < quality.frameMs) {
      frame = requestAnimationFrame(draw);
      return;
    }
    const seconds = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    settling -= seconds;
    const watched = focused === null ? undefined : bodies.get(focused);
    const inSky = watched?.moons.some((moon) => moon.key === pickedMoon && !moon.leaving);
    focusedMoon = inSky ? pickedMoon : null;
    if (!calm.matches) {
      time += seconds;
      orbitTime += seconds * flow * (focused === null ? 1 : 0.1);
      driftTime += seconds * flow * (1 - (1 - SLOW_MOTION) * cine);
      moonTime += seconds * flow * moonFlow;
    }
    const pointing = hovered !== null && hovered !== focused && !drag?.moved ? 1 : 0;
    const quick = calm.matches ? 1 : 1 - Math.exp(-seconds * 10);
    flow += (1 - pointing - flow) * quick;
    const sunPointed = hovered === GALAXY_SUN_KEY ? 1 : 0;
    spotlight += (pointing - sunPointed - spotlight) * quick;
    sunLook += (sunPointed - sunLook) * quick;
    const filming = focused !== null && bodies.has(focused) ? 1 : 0;
    if (filming) filmed = focused;
    let next = cine + (filming - cine) * (calm.matches ? 1 : 1 - Math.exp(-seconds * 1.8));
    // On the way to a planet the blur comes with the camera, and on the way back it leaves with it.
    if (flight?.rise === 0) {
      next = filming
        ? Math.min(next, Math.max(cine, flight.eased))
        : Math.max(next, Math.min(cine, 1 - flight.eased));
    }
    cine = next;
    moonFlow += ((hoveredMoon === null && focusedMoon === null ? 1 : 0) - moonFlow) * quick;
    comets = comets.filter((comet) => time - comet.startedAt < COMET_SECONDS);
    bursts = bursts.filter((burst) => time - burst.startedAt < BURST_SECONDS);
    waves = waves.filter((wave) => time - wave.startedAt < WAVE_SECONDS);
    resize();
    moveBodies(seconds);
    moveCamera(seconds);
    frameCount += 1;
    if (quality.enhanced && quality.bake > 0) bakeSurfaces();
    else freeSurfaces();
    const made = quality.enhanced ? ensureFrames() : null;
    if (made === null) freeFrames();
    target = made?.draw ?? null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, canvas.width, canvas.height);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    drawSky();
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    drawHalos();
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    drawSpheres();
    gl.depthMask(false);
    const set = use(quality.enhanced ? resources.ringHd : resources.ring);
    for (const body of bodies.values()) {
      if (!bodyMotion(body.seed, body.status === "idle").ringed) continue;
      if (body.clear < 0.5) continue;
      set.vec("uO", body.position);
      set.float("uS", body.at.size * 1.95);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.blendFunc(gl.ONE, gl.ONE);
    drawOrbits();
    drawPoints();
    drawLinks();
    drawGlows();
    drawBursts();
    drawComets();
    gl.depthMask(true);
    if (made) finishFrame(made);
    moveElements(now);
    options.onFrame?.(
      [...bodies.values()].map(({ key, status, screen }) => ({ key, status, ...screen })),
    );
    if (ticking) return;
    if (!calm.matches || settling > 0 || baking()) frame = requestAnimationFrame(draw);
  }

  /** Paints one frame at once, even while the window is hidden and has no frames of its own. */
  function tick() {
    cancelAnimationFrame(frame);
    frame = 0;
    ticking = true;
    draw(performance.now());
    ticking = false;
  }

  function paint(settleSeconds = 0) {
    settling = Math.max(settling, settleSeconds);
    if (frame === 0) frame = requestAnimationFrame(draw);
  }

  function arrange() {
    const groups: readonly (readonly GalaxyStatus[])[] = [
      ["needsYou"],
      ["working"],
      ["failed", "limited", "done"],
    ];
    const present = [...bodies.values()]
      .filter((body) => !body.leaving)
      .sort((a, b) => (a.key < b.key ? -1 : 1));
    const members = groups.map((statuses) =>
      present.filter((body) => statuses.includes(body.status)),
    );
    const idle = present.filter((body) => body.status === "idle");
    layout = galaxyLayout({ counts: members.map((list) => list.length), idle: idle.length });
    const queues = members.map((list) => [...list]);
    layout.orbits.forEach((orbit, index) => {
      const queue = orbit.belt ? idle : queues[orbit.group]!;
      const members = queue.splice(0, orbit.count);
      const jitters = members.map((body) => (orbit.belt ? bodyMotion(body.seed, true).jitter : 0));
      const slots = orbitSlots({
        base: orbit.phase + orbitTime * orbit.speed,
        jitters,
        // The belt's rocks keep their even spacing.
        angles: members.map((body) => (orbit.belt || body.at.radius === 0 ? null : body.at.angle)),
      });
      members.forEach((body, position) => {
        const jitter = jitters[position]!;
        body.orbit = index;
        body.slot = slots[position]!;
        body.radius = orbit.radius + jitter * 0.9;
        body.size = orbit.belt
          ? layout.size * 0.2 + 0.06
          : layout.size * (body.status === "needsYou" ? 1.15 : 1);
      });
    });
  }

  function setScene(scene: GalaxyScene) {
    // Nothing moves away from under the pointer.
    if (hovered !== null && focused === null) lateScene = scene;
    else applyScene(scene);
  }

  function applyScene(scene: GalaxyScene) {
    lateScene = null;
    links = scene.links;
    const keys = new Set(scene.planets.map((planet) => planet.key));
    for (const body of bodies.values()) if (!keys.has(body.key)) body.leaving = true;
    const born: Body[] = [];
    for (const { key, status } of scene.planets) {
      const body = bodies.get(key);
      if (!body) {
        const made: Body = {
          key,
          status,
          seed: hashKey(key),
          leaving: false,
          orbit: 0,
          slot: 0,
          radius: 0,
          size: 0,
          at: { angle: 0, radius: 0, size: 0, lean: 0, lift: 0 },
          moons: [],
          position: [0, 0, 0],
          screen: { x: 0, y: 0, depth: 0, size: 0 },
          clear: 1,
          pointed: 0,
          haze: { now: 0, goal: hazes.get(key) ?? 0 },
          labelShown: false,
          labelSide: "below",
          labelReach: 0,
        };
        bodies.set(key, made);
        born.push(made);
        continue;
      }
      body.leaving = false;
      if (body.status === status) continue;
      const color =
        status === "needsYou" || status === "limited" || status === "failed" || status === "done"
          ? statusColor(status)
          : null;
      if (color && !calm.matches) waves.push({ key, color, startedAt: time });
      body.status = status;
    }
    arrange();
    for (const body of born) {
      const orbit = layout.orbits[body.orbit]!;
      body.at.angle = orbit.phase + orbitTime * orbit.speed + body.slot;
      body.at.radius = body.radius;
      body.at.lean = orbit.lean;
      body.at.lift = bodyMotion(body.seed, body.status === "idle").lift;
      growMoons(body.key);
    }
    for (const key of moonLists.keys()) if (!keys.has(key)) moonLists.delete(key);
    if (focused !== null && !keys.has(focused)) {
      focused = null;
      pickedMoon = null;
      focusedMoon = null;
    }
    paint(2);
  }

  /** The subagents of a planet in any order, which may come before the planet does. */
  function setMoons(key: string, moons: readonly GalaxyMoon[]) {
    moonLists.set(key, moons);
    growMoons(key);
    paint(0.6);
  }

  function growMoons(key: string) {
    const body = bodies.get(key);
    const list = moonLists.get(key);
    if (!body || !list) return;
    const tones = new Map(list.map((moon) => [moon.key, moon.tone]));
    const slots = moonSlots({ drawn: body.moons, wanted: [...tones.keys()], most: MAX_MOONS });
    for (const moon of body.moons) {
      moon.leaving = !tones.has(moon.key);
      moon.tone = tones.get(moon.key) ?? moon.tone;
    }
    const drawn = new Set(body.moons.map((moon) => moon.key));
    for (const [moonKey, slot] of slots) {
      if (drawn.has(moonKey)) continue;
      body.moons.push({
        key: moonKey,
        tone: tones.get(moonKey)!,
        seed: hashKey(moonKey),
        slot,
        leaving: false,
        grown: 0,
        position: body.position,
        size: 0,
      });
    }
  }

  function attachMoon(planet: string, key: string, element: GalaxyElements) {
    const own = new AbortController();
    const { signal } = own;
    const { hit } = element;
    const held: MoonElements = {
      planet,
      ...element,
      half: 0,
      shown: false,
      hidAt: Number.NEGATIVE_INFINITY,
    };
    moonElements.set(key, held);
    const unobserve = observeResize(element.label, () => {
      held.half = element.label.offsetWidth / 2;
      paint();
    });
    const point = (next: string | null) => {
      hoveredMoon = next;
      paint(0.6);
    };
    const leave = () => {
      if (hoveredMoon === key) point(null);
    };
    hit.addEventListener("pointerenter", (e) => e.pointerType !== "touch" && point(key), {
      signal,
    });
    hit.addEventListener("pointerleave", leave, { signal });
    hit.addEventListener("focus", () => hit.matches(":focus-visible") && point(key), { signal });
    hit.addEventListener("blur", leave, { signal });
    paint();
    return () => {
      own.abort();
      unobserve();
      leave();
      moonElements.delete(key);
    };
  }

  function setHaze(key: string, haze: number) {
    hazes.set(key, haze);
    const body = bodies.get(key);
    if (body) body.haze.goal = haze;
    paint(1);
  }

  function setQuality(next: GalaxyQuality) {
    if (quality === GALAXY_QUALITY[next]) return;
    if (quality.bake !== GALAXY_QUALITY[next].bake) freeSurfaces();
    quality = GALAXY_QUALITY[next];
    paint(0.3);
  }

  function setPalette(next: GalaxyPalette) {
    palette = next;
    paint(0.6);
  }

  function attach(key: string, element: GalaxyElements) {
    elements.set(key, element);
    const measure = () => {
      const { offsetWidth, offsetHeight } = element.label;
      labelSizes.set(key, { width: offsetWidth, height: offsetHeight });
      paint();
    };
    measure();
    const unobserve = observeResize(element.label, measure);
    const own = new AbortController();
    const { signal } = own;
    const { hit } = element;
    const enter = () => hover(key);
    const leave = () => {
      if (pressed === key) pressed = null;
      if (hovered === key) hover(null);
    };
    hit.addEventListener("pointerenter", (e) => e.pointerType !== "touch" && enter(), { signal });
    hit.addEventListener("pointerleave", leave, { signal });
    hit.addEventListener("focus", () => hit.matches(":focus-visible") && enter(), { signal });
    hit.addEventListener("blur", leave, { signal });
    hit.addEventListener(
      "pointerdown",
      () => {
        pressed = key;
        paint(0.6);
      },
      { signal },
    );
    return () => {
      own.abort();
      unobserve();
      leave();
      if (elements.get(key) !== element) return;
      elements.delete(key);
      labelSizes.delete(key);
    };
  }

  function hover(key: string | null) {
    if (hovered === key) return;
    hovered = key;
    labelsAt = 0;
    if (key === null && lateScene) applyScene(lateScene);
    for (const listener of hoverListeners) listener();
    paint(0.6);
  }

  function focus(key: string | null, moonKey: string | null = null) {
    const body = key === null ? undefined : bodies.get(key);
    const news = body !== undefined && focused !== key;
    const moon = body?.moons.find((option) => option.key === moonKey);
    const left = !news && focusedMoon !== null && !moon;
    // The flight starts from wherever the camera is: overview, another planet, or mid-flight.
    if (
      (news || (body === undefined && focused !== null)) &&
      !calm.matches &&
      camera.distance > 0
    ) {
      flight = {
        from: { ...camera, target: camera.target },
        startedAt: time,
        seconds: news && focused !== null ? 2 : 1.7,
        rise: news && focused !== null ? 1.1 : 0,
        eased: 0,
      };
    }
    focused = body ? key : null;
    pickedMoon = body ? moonKey : null;
    focusedMoon = moon ? moonKey : null;
    diving = false;
    hover(null);
    labelsAt = 0;
    if (body && moon) {
      // With the planet behind it.
      const [x, , z] = add(moon.position, body.position, -1);
      wanted.yaw = camera.yaw + turn(Math.atan2(x, z) + 0.5 - camera.yaw);
      paint(2);
      return;
    }
    if (body && !left) {
      // Three quarters round from the sun: its day, its night and the lit edge between them,
      // from whichever side is the short way round.
      const sun = Math.atan2(-body.position[0], -body.position[2]);
      const sides = [sun + THREE_QUARTERS, sun - THREE_QUARTERS].map((side) =>
        turn(side - camera.yaw),
      );
      wanted.yaw = camera.yaw + sides.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
    }
    if (body && news && !calm.matches) {
      const color = body.status === "idle" ? palette.star : statusColor(body.status);
      waves.push({ key: body.key, color, startedAt: time });
      bursts.push({ key: body.key, startedAt: time });
    }
    paint((flight?.seconds ?? 0) + 2);
  }

  /** Into the planet the user looks at; resolves when the screen is full of it. */
  function dive() {
    if (focused === null || calm.matches) return Promise.resolve();
    diving = true;
    flight = null;
    paint(1);
    return new Promise<void>((resolve) => setTimeout(resolve, DIVE_MS));
  }

  const onSun = (event: MouseEvent) => {
    if (focused !== null) return false;
    const area = stage.getBoundingClientRect();
    const sun = toScreen([0, 0, 0]);
    const x = event.clientX - area.left - sun.x;
    const y = event.clientY - area.top - sun.y;
    return Math.hypot(x, y) < Math.max(sun.scale * 0.9, 22);
  };

  /** The sun flares, and the camera goes back to where it began. */
  function flare() {
    wanted.zoom = 1;
    wanted.pitch = 0.52;
    if (!calm.matches) {
      flaredAt = time;
      waves.push({ key: null, color: palette.needsYou, startedAt: time });
    }
    paint(2);
  }

  /** Keeps an element beside the planet under the pointer. */
  function attachCard(element: HTMLElement) {
    card = element;
    const measure = () => {
      cardSize = { width: element.offsetWidth, height: element.offsetHeight };
      moveCard();
    };
    measure();
    const unobserve = observeResize(element, measure);
    return () => {
      unobserve();
      if (card === element) card = null;
    };
  }

  function subscribeHover(listener: () => void) {
    hoverListeners.add(listener);
    return () => void hoverListeners.delete(listener);
  }

  function zoomBy(factor: number) {
    if (focused !== null) return;
    wanted.zoom = clamp(wanted.zoom * factor, 0.4, 1.4);
    paint(1);
  }

  let drag: { id: number; x: number; y: number; moved: boolean } | null = null;
  let dragged = false;
  stage.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0 || !(event.target instanceof Element)) return;
      dragged = false;
      if (event.target !== canvas && !event.target.closest("[data-galaxy-planet]")) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    },
    listen,
  );
  stage.addEventListener(
    "pointermove",
    (event) => {
      if (event.target === canvas) {
        const over = drag?.moved !== true && onSun(event);
        canvas.style.cursor = over ? "pointer" : "";
        if (over) hover(GALAXY_SUN_KEY);
        else if (hovered === GALAXY_SUN_KEY) hover(null);
      }
      if (drag?.id !== event.pointerId) return;
      const x = event.clientX - drag.x;
      const y = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(x, y) < 4) return;
      if (!drag.moved) stage.setPointerCapture(event.pointerId);
      drag = { ...drag, x: event.clientX, y: event.clientY, moved: true };
      wanted.yaw -= x * 0.006;
      wanted.pitch = clamp(wanted.pitch + y * 0.004, 0.12, 1.3);
      paint(0.5);
    },
    listen,
  );
  const drop = () => {
    dragged = drag?.moved ?? false;
    drag = null;
    pressed = null;
    paint(0.6);
  };
  stage.addEventListener("pointerup", drop, listen);
  stage.addEventListener(
    "pointerleave",
    () => void (hovered === GALAXY_SUN_KEY && hover(null)),
    listen,
  );
  stage.addEventListener("pointercancel", drop, listen);
  // The press that ends a drag is not a click.
  stage.addEventListener(
    "click",
    (event) => {
      if (!dragged) return;
      dragged = false;
      event.stopPropagation();
      event.preventDefault();
    },
    { ...listen, capture: true },
  );
  stage.addEventListener(
    "wheel",
    (event) => {
      if (!(event.target instanceof Element)) return;
      if (event.target !== canvas && !event.target.closest("[data-galaxy-planet]")) return;
      event.preventDefault();
      zoomBy(Math.exp(clamp(event.deltaY, -60, 60) * (event.ctrlKey ? 0.01 : 0.0025)));
    },
    { ...listen, passive: false },
  );
  canvas.addEventListener("click", (event) => void (onSun(event) && flare()), listen);
  canvas.addEventListener(
    "webglcontextlost",
    (event) => {
      event.preventDefault();
      lost = true;
    },
    listen,
  );
  canvas.addEventListener(
    "webglcontextrestored",
    () => {
      lost = false;
      frames = null;
      surfaces.clear();
      resources = createResources(gl);
      trophyShape = null;
      setTrophies(trophies);
      paint();
    },
    listen,
  );
  document.addEventListener("visibilitychange", () => paint(), listen);
  calm.addEventListener("change", () => paint(), listen);
  const measureStage = () => {
    width = stage.clientWidth;
    height = stage.clientHeight;
    paint(0.3);
  };
  measureStage();
  const unobserveStage = observeResize(stage, measureStage);

  function destroy() {
    abort.abort();
    unobserveStage();
    cancelAnimationFrame(frame);
    lost = true;
    // A strict render attaches the same canvas again at once, and needs its context.
    setTimeout(() => {
      if (!canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
    });
  }

  return {
    setScene,
    setMoons,
    attachMoon,
    setHaze,
    setPalette,
    setQuality,
    setTrophies,
    attach,
    attachCard,
    focus,
    dive,
    tick,
    subscribeHover,
    hoveredKey: () => hovered,
    destroy,
  };
}

export type AgentGalaxy = NonNullable<ReturnType<typeof createAgentGalaxy>>;

function moonOrbit(body: Body, slot: number, time: number) {
  return {
    radius: body.at.size * (1.6 + (slot % 3) * 0.32),
    angle: slot * 2.2 + 1 + time * (0.75 - (slot % 5) * 0.1),
    lean: 0.45 - (slot % 5) * 0.22,
  };
}
