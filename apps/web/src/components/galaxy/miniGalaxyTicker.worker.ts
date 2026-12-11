// A hidden page throttles its timers; a worker's keep their pace.
const TICK_MS = 80;
let timer: ReturnType<typeof setInterval> | undefined;

self.addEventListener("message", (event: MessageEvent<"start" | "stop">) => {
  clearInterval(timer);
  timer = event.data === "start" ? setInterval(() => self.postMessage(0), TICK_MS) : undefined;
});
