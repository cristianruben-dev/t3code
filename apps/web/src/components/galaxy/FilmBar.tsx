import { T, useGT, useLocale } from "gt-react";
import { PauseIcon, PlayIcon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";

import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { filmDensity, filmIsEmpty, filmMoments, type DayFilm, type FilmMoment } from "./film.logic";

const FILM_LENGTH_MS = 30_000;
const FRAME_MS = 1000 / 15;
const DENSITY_BUCKETS = 96;
const MAX_FRAME_GAP_MS = 250;

const MARK_TONE: Record<FilmMoment["status"], string> = {
  needsYou: "bg-primary",
  done: "bg-success",
  failed: "bg-destructive",
  limited: "bg-warning",
};

/**
 * Plays the film in about 30 seconds of real time: about 15 updates a second, once a second
 * under reduced motion, and no jump after the tab was hidden. Stops at the end.
 */
export function useFilmClock(input: {
  readonly film: DayFilm | null;
  readonly ms: number;
  readonly playing: boolean;
  readonly onSeek: (ms: number) => void;
  readonly onPlayingChange: (playing: boolean) => void;
}) {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const seek = useEffectEvent(input.onSeek);
  const stop = useEffectEvent(() => input.onPlayingChange(false));
  const currentMs = useEffectEvent(() => input.ms);
  const startMs = input.film?.startMs ?? 0;
  const endMs = input.film?.endMs ?? 0;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives the playhead from the animation frame clock, an external system
  useEffect(() => {
    if (!input.playing) return;
    if (endMs <= startMs) {
      stop();
      return;
    }
    const speed = (endMs - startMs) / FILM_LENGTH_MS;
    const every = reducedMotion ? 1000 : FRAME_MS;
    let position = currentMs() >= endMs ? startMs : Math.max(currentMs(), startMs);
    let last = performance.now();
    let lastSeek = Number.NEGATIVE_INFINITY;
    let frame = 0;
    const tick = (now: number) => {
      const gap = document.hidden ? 0 : Math.min(now - last, MAX_FRAME_GAP_MS);
      last = now;
      position += gap * speed;
      if (position >= endMs) {
        seek(endMs);
        stop();
        return;
      }
      if (now - lastSeek >= every) {
        lastSeek = now;
        seek(position);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [input.playing, startMs, endMs, reducedMotion]);
}

function densityPaths(film: DayFilm) {
  const density = filmDensity(film, DENSITY_BUCKETS);
  const points = density.map((value, index) => {
    const x = ((index + 0.5) / density.length) * 100;
    return `${x.toFixed(2)} ${(32 - value * 30).toFixed(2)}`;
  });
  const line = `M0 ${(32 - (density[0] ?? 0) * 30).toFixed(2)} L${points.join(" L")} L100 ${(32 - (density.at(-1) ?? 0) * 30).toFixed(2)}`;
  return { line, area: `${line} L100 32 L0 32 Z` };
}

function Shell(props: { readonly children: React.ReactNode }) {
  return (
    <div className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card/92 px-3 py-2">
      {props.children}
    </div>
  );
}

export function FilmBar(props: {
  readonly film: DayFilm | null;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly ms: number;
  readonly playing: boolean;
  readonly onSeek: (ms: number) => void;
  readonly onPlayingChange: (playing: boolean) => void;
  readonly onClose: () => void;
}) {
  const { film, ms, playing } = props;
  const gt = useGT();
  const locale = useLocale();
  useFilmClock(props);

  const closeButton = (
    <Button
      size="icon-xs"
      variant="ghost-muted"
      aria-label={gt`Close the film`}
      title={gt`Close the film`}
      onClick={props.onClose}
    >
      <XIcon aria-hidden />
    </Button>
  );

  if (film === null || filmIsEmpty(film)) {
    return (
      <Shell>
        <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">
          {props.loading ? (
            <>
              <Spinner size="sm" />
              <T>Reading the last 24 hours</T>
            </>
          ) : (
            <T>Nothing happened in the last 24 hours</T>
          )}
        </p>
        {closeButton}
      </Shell>
    );
  }

  const clock = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
  const span = film.endMs - film.startMs;
  const at = Math.min(Math.max(ms, film.startMs), film.endMs);
  const fraction = span > 0 ? (at - film.startMs) / span : 0;
  const { line, area } = densityPaths(film);
  const moments = filmMoments(film);
  const time = clock.format(at);

  return (
    <Shell>
      <Button
        size="icon-xs"
        variant="ghost-muted"
        aria-label={playing ? gt`Pause` : gt`Play`}
        title={playing ? gt`Pause` : gt`Play`}
        onClick={() => props.onPlayingChange(!playing)}
      >
        {playing ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
      </Button>
      <span className="shrink-0 text-sm font-medium whitespace-nowrap tabular-nums">{time}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="relative h-8">
          <svg
            className="absolute inset-0 size-full text-info"
            viewBox="0 0 100 32"
            preserveAspectRatio="none"
            aria-hidden
          >
            <path d={area} className="fill-current opacity-20" />
            <path
              d={line}
              className="stroke-current opacity-60"
              fill="none"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {moments.map((moment) => (
            <span
              key={`${moment.atMs}:${moment.status}`}
              aria-hidden
              className={`pointer-events-none absolute bottom-0 h-2 w-0.5 -translate-x-1/2 rounded-full ${MARK_TONE[moment.status]}`}
              style={{ left: `${((moment.atMs - film.startMs) / span) * 100}%` }}
            />
          ))}
          <input
            type="range"
            className="peer absolute inset-0 size-full cursor-pointer opacity-0"
            aria-label={gt`Time of day`}
            aria-valuetext={time}
            min={film.startMs}
            max={film.endMs}
            step={1000}
            value={at}
            onChange={(event) => {
              props.onPlayingChange(false);
              props.onSeek(event.currentTarget.valueAsNumber);
            }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-foreground/50"
            style={{ left: `${fraction * 100}%` }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground transition-transform peer-hover:scale-125 peer-focus-visible:ring-2 peer-focus-visible:ring-inset peer-focus-visible:ring-ring peer-active:scale-90"
            style={{ left: `${fraction * 100}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground tabular-nums">
          <span>{clock.format(film.startMs)}</span>
          {props.failed ? (
            <span className="truncate">
              <T>Some agents could not be read, so parts are approximate</T>
            </span>
          ) : null}
          <span>{clock.format(film.endMs)}</span>
        </div>
      </div>
      {closeButton}
    </Shell>
  );
}
