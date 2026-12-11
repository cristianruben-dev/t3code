import type { GalaxyStatus } from "./agentGalaxy";
import { bodyMotion, hashKey } from "./agentGalaxy.logic";
import { BILLBOARD, HEAD, NOISE, PLANET, RING, RING_VERTEX } from "./agentGalaxy.shaders";

const SIZE = 96;
const IDLE_MS = 3_000;
const CACHE_LIMIT = 256;
const RED: readonly [number, number, number] = [1, 0.34, 0.38];

// The camera looks at the planet from a little above, as the galaxy does.
const PITCH = 0.5;
const DISTANCE = 4;
const EYE = [0, DISTANCE * Math.sin(PITCH), DISTANCE * Math.cos(PITCH)] as const;
const FORWARD = [0, -Math.sin(PITCH), -Math.cos(PITCH)] as const;
const RIGHT = [1, 0, 0] as const;
const UP = [0, Math.cos(PITCH), -Math.sin(PITCH)] as const;
/** The ring reaches almost twice the planet's radius, so a ringed planet is drawn smaller. */
const RING_SCALE = 1.95;
const LENS_PLAIN = 3.5;
const LENS_RINGED = 1.76;

interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  readonly planet: WebGLProgram;
  readonly ring: WebGLProgram;
  readonly quad: WebGLVertexArrayObject;
}

let stage: Stage | null = null;
let unsupported = false;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;
const cache = new Map<string, string>();

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (shader === null) throw new Error("The portrait's shader could not be created.");
    gl.shaderSource(shader, HEAD + source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "a");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? "The portrait's shader did not link.");
  }
  return program;
}

function release() {
  clearTimeout(releaseTimer);
  const current = stage;
  stage = null;
  current?.gl.getExtension("WEBGL_lose_context")?.loseContext();
}

function acquire(): Stage | null {
  if (unsupported || typeof document === "undefined") return null;
  if (stage !== null) return stage;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false });
  if (gl === null) {
    unsupported = true;
    return null;
  }
  try {
    const quad = gl.createVertexArray();
    gl.bindVertexArray(quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    stage = {
      canvas,
      gl,
      planet: link(gl, BILLBOARD, NOISE + PLANET),
      ring: link(gl, RING_VERTEX, RING),
      quad,
    };
  } catch {
    unsupported = true;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return null;
  }
  canvas.addEventListener("webglcontextlost", () => {
    if (stage?.canvas === canvas) stage = null;
  });
  return stage;
}

function camera(gl: WebGL2RenderingContext, program: WebGLProgram, lens: number) {
  gl.useProgram(program);
  const at = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform3fv(at("uC"), EYE);
  gl.uniform3fv(at("uR"), RIGHT);
  gl.uniform3fv(at("uU"), UP);
  gl.uniform3fv(at("uF"), FORWARD);
  gl.uniform2f(at("uP"), lens, lens);
  gl.uniform1f(at("uT"), 0);
  gl.uniform1f(at("uD"), 1);
  return at;
}

function draw(current: Stage, seed: number, failed: boolean) {
  const { gl, planet, ring, quad } = current;
  const motion = bodyMotion(seed, false);
  gl.viewport(0, 0, SIZE, SIZE);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.bindVertexArray(quad);

  const lens = motion.ringed ? LENS_RINGED : LENS_PLAIN;
  const body = camera(gl, planet, lens);
  gl.uniform3f(body("uO"), 0, 0, 0);
  gl.uniform1f(body("uS"), 1);
  gl.uniform1i(body("uK"), motion.kind);
  gl.uniform1f(body("uSp"), (seed % 63) / 10);
  gl.uniform1f(body("uSeed"), (seed >>> 5) % 41);
  gl.uniform3fv(body("uTint"), RED);
  gl.uniform1f(body("uTinted"), failed ? 0.6 : 0);
  gl.uniform1f(body("uAlpha"), 1);
  gl.uniform1f(body("uLight"), 1);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  if (motion.ringed) {
    gl.depthMask(false);
    const band = camera(gl, ring, lens);
    gl.uniform3f(band("uO"), 0, 0, 0);
    gl.uniform1f(band("uS"), RING_SCALE);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

/**
 * A small picture of the planet a thread has in the galaxy, as a PNG data URL with a clear
 * background, drawn once with the galaxy's own shaders. It shows the planet the thread has when
 * it works, even if the thread rests now. Null without WebGL 2 or when drawing fails.
 */
export function planetPortrait(key: string, status: GalaxyStatus): string | null {
  const failed = status === "failed";
  const id = `${key}|${failed ? 1 : 0}`;
  const known = cache.get(id);
  if (known !== undefined) return known;
  const current = acquire();
  if (current === null) return null;
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(release, IDLE_MS);
  try {
    draw(current, hashKey(key), failed);
    if (current.gl.isContextLost()) return null;
    const image = current.canvas.toDataURL("image/png");
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    cache.set(id, image);
    return image;
  } catch {
    return null;
  }
}
