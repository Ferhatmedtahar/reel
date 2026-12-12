import { REPLAY_LEAD_IN_MS } from '@app/shared';
import { Replayer } from '@rrweb/replay';
import '@rrweb/replay/dist/style.css';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Button } from '../../shared/ui/button.tsx';
import {
  clampMs,
  clock,
  neighbourError,
  seekTargetFor,
  type Marker,
  type RecordedEvent,
} from './replay-model.ts';

/** The few Replayer members this file uses. The library's own types come from a package without a typings file. */
interface PlayerApi {
  play(offset?: number): void;
  pause(offset?: number): void;
  getCurrentTime(): number;
  getMetaData(): { totalTime: number };
  setConfig(config: Record<string, unknown>): void;
  on(event: string, handler: (payload: never) => void): void;
  destroy(): void;
  wrapper: HTMLElement;
  iframe: HTMLIFrameElement;
}

const SPEEDS = [1, 2, 4, 8] as const;

export interface PlayerHandle {
  seek(ms: number): void;
  current(): number;
}

interface Props {
  events: RecordedEvent[];
  markers: Marker[];
  /** Where to start, ms. */
  startAt: number;
  onTime?: (ms: number) => void;
  ref?: Ref<PlayerHandle>;
  /** Called when the viewer asks to pin a note to the current moment. */
  onAddMark?: (offsetMs: number) => void;
}

/** Marker look: errors stand out (accent), everything else stays quiet. Shape differs too, not only colour. */
const MARKER_STYLE: Record<Marker['kind'], string> = {
  error: 'h-4 w-1 bg-accent',
  request: 'h-3 w-0.5 bg-accent opacity-60',
  rage_click: 'h-3 w-1 bg-accent opacity-80 rounded-full',
  dead_click: 'h-2 w-0.5 bg-muted',
  pageview: 'h-2.5 w-0.5 bg-ink opacity-50',
  custom: 'h-2 w-0.5 bg-muted',
  log: 'h-2 w-0.5 bg-muted',
  server_request: 'h-3 w-0.5 bg-accent opacity-60',
  server_error: 'h-4 w-1 bg-accent',
  mark: 'h-4 w-1.5 bg-ink rounded-sm',
};

export function ReplayPlayer({ events, markers, startAt, onTime, ref, onAddMark }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<PlayerApi | null>(null);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState(startAt);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [skipInactive, setSkipInactive] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const currentRef = useRef(startAt);
  currentRef.current = current;

  // Fit the recorded page into the stage: scale the player's wrapper to the available width and height.
  const fit = useCallback((w: number, h: number) => {
    const stage = stageRef.current;
    const player = playerRef.current;
    if (!stage || !player || !w || !h) return;
    const scale = Math.min(stage.clientWidth / w, stage.clientHeight / h, 1);
    player.wrapper.style.transform = `scale(${scale})`;
    player.wrapper.style.transformOrigin = 'top left';
    const frame = player.wrapper.parentElement;
    if (frame) {
      frame.style.width = `${w * scale}px`;
      frame.style.height = `${h * scale}px`;
    }
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.replaceChildren();
    const host = document.createElement('div');
    host.className = 'mx-auto overflow-hidden';
    stage.appendChild(host);
    let player: PlayerApi;
    try {
      player = new Replayer(events as never[], {
        root: host,
        speed: 1,
        skipInactive: true,
        mouseTail: false,
        // Only when the recording changed a canvas (a project that turned canvas capture on).
        UNSAFE_replayCanvas: false,
        showWarning: false,
      }) as unknown as PlayerApi;
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'The recording could not be opened');
      return;
    }
    playerRef.current = player;
    setTotal(player.getMetaData().totalTime);
    let size = { w: 0, h: 0 };
    player.on('resize', ((d: { width: number; height: number }) => {
      size = { w: d.width, h: d.height };
      fit(size.w, size.h);
    }) as never);
    player.on('finish', (() => setPlaying(false)) as never);
    const observer = new ResizeObserver(() => fit(size.w, size.h));
    observer.observe(stage);

    player.pause(startAt);
    setCurrent(startAt);

    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      if (now - last > 100) {
        last = now;
        const t = player.getCurrentTime();
        if (Math.abs(t - currentRef.current) >= 50) {
          setCurrent(t);
          onTime?.(t);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      player.destroy();
      playerRef.current = null;
      stage.replaceChildren();
    };
    // The player is rebuilt only when the recording itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);

  useEffect(() => {
    playerRef.current?.setConfig({ speed, skipInactive });
  }, [speed, skipInactive]);

  const seek = useCallback(
    (ms: number) => {
      const p = playerRef.current;
      if (!p) return;
      const to = clampMs(ms, total);
      if (playing) p.play(to);
      else p.pause(to);
      setCurrent(to);
      onTime?.(to);
    },
    [playing, total, onTime],
  );

  useImperativeHandle(ref, () => ({ seek, current: () => currentRef.current }), [seek]);

  const toggle = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (playing) {
      p.pause();
      setPlaying(false);
    } else {
      // At the very end, play again from the start.
      p.play(currentRef.current >= total - 50 ? 0 : currentRef.current);
      setPlaying(true);
    }
  }, [playing, total]);

  // Keyboard: space, left and right (5 s), j and k (next and previous error). Ignored while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ') {
        e.preventDefault();
        toggle();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seek(currentRef.current - 5000);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seek(currentRef.current + 5000);
      } else if (e.key === 'j' || e.key === 'k') {
        const m = neighbourError(markers, currentRef.current, e.key === 'j' ? 1 : -1);
        if (m) seek(seekTargetFor(m, REPLAY_LEAD_IN_MS));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, seek, markers]);

  if (failed) {
    return (
      <div role="alert" className="flex h-full items-center justify-center p-6 text-center text-sm">
        <p className="text-accent-ink">This recording could not be opened: {failed}</p>
      </div>
    );
  }

  const pct = (ms: number) => (total > 0 ? `${Math.min(100, (ms / total) * 100)}%` : '0%');

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div
        ref={stageRef}
        className="min-h-0 flex-1 overflow-hidden rounded-xl bg-sunken"
        aria-label="Session recording"
      />

      <div className="flex flex-col gap-2">
        <div className="relative h-6">
          {/* The scrubber is a real range input, so it works with keyboard and assistive tech. */}
          <input
            type="range"
            min={0}
            max={Math.max(total, 1)}
            step={50}
            value={Math.min(current, total)}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="Position in the recording"
            aria-valuetext={`${clock(current)} of ${clock(total)}`}
            className="absolute inset-x-0 top-2.5 h-1 w-full cursor-pointer appearance-none rounded-full bg-sunken accent-[var(--accent)]"
          />
          {markers.map((m) => (
            <button
              key={`${m.kind}-${m.id}`}
              type="button"
              title={`${clock(m.offsetMs)} · ${m.label}`}
              aria-label={`${m.kind.replace('_', ' ')} at ${clock(m.offsetMs)}: ${m.label}`}
              onClick={() => seek(seekTargetFor(m, REPLAY_LEAD_IN_MS))}
              className="absolute top-0 flex h-6 w-3 -translate-x-1/2 items-center justify-center"
              style={{ left: pct(m.offsetMs) }}
            >
              <span className={`block rounded-full ${MARKER_STYLE[m.kind]}`} />
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={toggle} className="w-20" aria-keyshortcuts="Space">
            {playing ? 'Pause' : 'Play'}
          </Button>
          <span className="text-sm tabular-nums text-muted" aria-live="off">
            {clock(current)} / {clock(total)}
          </span>
          <ToggleGroup
            aria-label="Playback speed"
            value={[String(speed)]}
            onValueChange={(v) => {
              const next = Number(v[0]);
              if ((SPEEDS as readonly number[]).includes(next)) setSpeed(next as 1 | 2 | 4 | 8);
            }}
            className="flex gap-0.5 rounded-lg border border-line bg-sunken/60 p-0.5"
          >
            {SPEEDS.map((s) => (
              <Toggle
                key={s}
                value={String(s)}
                className="h-7 rounded-md px-2.5 text-xs font-medium text-muted hover:text-ink data-[pressed]:bg-raised data-[pressed]:text-accent-ink data-[pressed]:shadow-[0_0_0_1px_var(--line-strong)]"
              >
                {s}x
              </Toggle>
            ))}
          </ToggleGroup>
          <label className="flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={skipInactive}
              onChange={(e) => setSkipInactive(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Skip inactivity
          </label>
          {onAddMark ? (
            <Button className="ml-auto h-8 text-xs" onClick={() => onAddMark(Math.round(current))}>
              Add note here
            </Button>
          ) : null}
        </div>
        <p className="hidden text-xs text-muted md:block">
          Space play or pause · ← → 5 seconds · j k next or previous error
        </p>
      </div>
    </div>
  );
}
