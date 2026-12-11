// A hidden page throttles its timers; a worker's keep their pace.
const TICK_MS = 80;
let timer: ReturnType<typeof setInterval> | undefined;

self.addEventListener("message", (event: MessageEvent<"start" | "stop">) => {
  clearInterval(timer);
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker ports do not accept a target origin
  timer = event.data === "start" ? setInterval(() => self.postMessage(0), TICK_MS) : undefined;
});
