import type { Heatmap, HeatmapSnapshot } from '@app/shared';
import { Replayer } from '@rrweb/replay';
import '@rrweb/replay/dist/style.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadRecording, useManifest } from '../sessions/api.ts';
import { mergeChunks } from '../sessions/replay-model.ts';
import {
  cellRects,
  heightForCells,
  iframeScrollFor,
  NOMINAL_WIDTH,
  rgbOf,
  scrollRects,
} from './heat-model.ts';

/**
 * Wait this long after the pageview before freezing the backdrop. Sites animate their content in, so the first
 * frame is often an empty background; a few seconds in, the page looks like a visitor sees it.
 */
const SETTLE_MS = 4000;

interface PlayerApi {
  pause(offset?: number): void;
  destroy(): void;
  getMetaData(): { totalTime: number };
  iframe: HTMLIFrameElement;
  wrapper: HTMLElement;
}

type Backdrop =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'failed' }
  | {
      status: 'ready';
      /** The recorded viewport: the iframe keeps this size so `vh` units mean what they meant to the visitor. */
      width: number;
      viewportHeight: number;
      /** The full document height at that viewport. */
      docHeight: number;
      /** Scrolls the frozen page to a document y. */
      scrollTo: (y: number) => void;
    };

/**
 * A frozen frame of a real recording of this route: the replayer is paused just after the pageview. The iframe
 * keeps the recorded viewport size (stretching it would grow every `100vh` section, plan 019); the stage scrolls
 * the page inside it instead. The live page is never loaded (it would break on auth and CSP).
 */
function useBackdrop(host: HTMLDivElement | null, snapshot: HeatmapSnapshot | null): Backdrop {
  const sessionId = snapshot?.sessionId ?? '';
  const snapTs = snapshot?.ts ?? 0;
  const snapW = snapshot?.viewportW ?? null;
  const manifest = useManifest(sessionId, !!snapshot);
  const [state, setState] = useState<Backdrop>({ status: sessionId ? 'loading' : 'none' });

  useEffect(() => {
    if (!sessionId || !host) {
      setState({ status: 'none' });
      return;
    }
    if (!manifest.data) {
      setState(manifest.isError ? { status: 'failed' } : { status: 'loading' });
      return;
    }
    const m = manifest.data;
    if (!m.available || m.firstTs === null) {
      setState({ status: 'failed' });
      return;
    }
    const ctl = new AbortController();
    let player: PlayerApi | null = null;
    let settle: ReturnType<typeof setTimeout> | undefined;
    setState({ status: 'loading' });
    loadRecording(sessionId, m, () => {}, ctl.signal)
      .then((chunks) => {
        if (ctl.signal.aborted) return;
        const events = mergeChunks(chunks);
        if (events.length < 2) throw new Error('too short');
        host.replaceChildren();
        player = new Replayer(events as never[], {
          root: host,
          mouseTail: false,
          showWarning: false,
          UNSAFE_replayCanvas: false,
        }) as unknown as PlayerApi;
        const total = player.getMetaData().totalTime;
        const at = snapTs - m.firstTs!;
        // Never go past the next full page load of the recording: that would show another page.
        const nextPage = events.find((e) => e.type === 4 && e.timestamp - m.firstTs! > at + 200);
        const limit = nextPage ? nextPage.timestamp - m.firstTs! - 50 : total;
        player.pause(Math.min(total, limit, Math.max(0, at + SETTLE_MS)));
        const iframe = player.iframe;
        iframe.style.pointerEvents = 'none';
        // Let the frame apply, then measure. Again a second later: fonts and images change the height.
        const measure = () => {
          if (!player || ctl.signal.aborted) return;
          const doc = iframe.contentDocument?.documentElement;
          const width = Number(iframe.width) || doc?.clientWidth || snapW || 1280;
          const viewportHeight = Number(iframe.height) || doc?.clientHeight || 800;
          const docHeight = Math.max(doc?.scrollHeight ?? 0, viewportHeight);
          setState({
            status: 'ready',
            width,
            viewportHeight,
            docHeight,
            scrollTo: (y) => iframe.contentWindow?.scrollTo(0, y),
          });
        };
        requestAnimationFrame(measure);
        settle = setTimeout(measure, 1000);
      })
      .catch(() => {
        if (!ctl.signal.aborted) setState({ status: 'failed' });
      });
    return () => {
      ctl.abort();
      clearTimeout(settle);
      player?.destroy();
      host.replaceChildren();
    };
  }, [host, sessionId, snapTs, snapW, manifest.data, manifest.isError]);

  return state;
}

function draw(canvas: HTMLCanvasElement, map: Heatmap, width: number, height: number) {
  const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const accent = rgbOf(getComputedStyle(document.documentElement).getPropertyValue('--accent'));
  if (map.kind === 'scroll') {
    ctx.font = '600 14px ui-sans-serif, system-ui, sans-serif';
    for (const r of scrollRects(map.scroll, width, height)) {
      ctx.fillStyle = `rgba(20, 22, 27, ${r.alpha})`;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      const label = `${Math.round(r.reached * 100)}% reached ${r.pct}%`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(20, 22, 27, 0.85)';
      ctx.fillRect(8, r.y + r.h - 30, tw + 16, 24);
      ctx.fillStyle = '#fafaf8';
      ctx.fillText(label, 16, r.y + r.h - 13);
    }
    return;
  }
  for (const r of cellRects(map.cells, map.maxCount, width)) {
    ctx.fillStyle = `rgba(${accent}, ${r.alpha})`;
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
}

/**
 * The page (a frozen recording, or a plain grid) with the heat overlay on top, scaled to fit the width. With a
 * recording, the stage is as tall as the page; a viewport-sized frame sticks to the top while the stage scrolls
 * past, and the page inside it scrolls by the same amount, so the overlay stays on its elements.
 */
export function HeatmapStage({ map }: { map: Heatmap }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [avail, setAvail] = useState(0);
  const backdrop = useBackdrop(host, map.snapshot);
  const ready = backdrop.status === 'ready' ? backdrop : null;

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail(el.clientWidth));
    ro.observe(el);
    setAvail(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const width = ready ? ready.width : NOMINAL_WIDTH[map.viewport];
  const height = ready
    ? map.kind === 'scroll'
      ? ready.docHeight
      : Math.max(ready.docHeight, heightForCells(map.cells, 0))
    : heightForCells(map.cells, map.kind === 'scroll' ? 3000 : 900);
  const frameHeight = ready ? Math.min(ready.viewportHeight, height) : height;
  const scale = avail > 0 ? Math.min(1, avail / width) : 1;

  useEffect(() => {
    if (canvasRef.current) draw(canvasRef.current, map, width, height);
  }, [map, width, height]);

  // Keep the frozen page scrolled to match how far the sticky frame has travelled down the stage.
  useEffect(() => {
    const stage = stageRef.current;
    const frame = frameRef.current;
    if (!ready || !stage || !frame) return;
    let raf = 0;
    const sync = () => {
      raf = 0;
      const passed = frame.getBoundingClientRect().top - stage.getBoundingClientRect().top;
      ready.scrollTo(iframeScrollFor(passed, scale, ready.docHeight, ready.viewportHeight));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(sync);
    };
    sync();
    // Scroll events do not bubble; capture catches whichever container scrolls the page.
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      cancelAnimationFrame(raf);
    };
  }, [ready, scale]);

  return (
    <div ref={outerRef} className="w-full">
      {backdrop.status === 'loading' ? (
        <p role="status" className="pb-2 text-xs text-muted">
          Loading a recording of this page to draw on…
        </p>
      ) : backdrop.status !== 'ready' ? (
        <p className="pb-2 text-xs text-muted">
          {backdrop.status === 'failed'
            ? 'The recording of this page could not be opened, so the map is drawn on a plain grid.'
            : 'No recording of this page at this screen size yet, so the map is drawn on a plain grid.'}
        </p>
      ) : null}
      {/* overflow-clip, not overflow-hidden: a scroll container here would stop the frame from sticking. */}
      <div
        ref={stageRef}
        className="relative overflow-clip rounded-xl bg-sunken"
        style={{ width: width * scale, height: height * scale }}
      >
        <div
          ref={frameRef}
          className="sticky top-0 overflow-hidden"
          style={{ width: width * scale, height: frameHeight * scale }}
        >
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{ width, height: frameHeight, transform: `scale(${scale})` }}
          >
            <div
              ref={setHost}
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
            />
          </div>
        </div>
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute left-0 top-0 origin-top-left"
          style={{ width, height, transform: `scale(${scale})` }}
          role="img"
          aria-label={`${map.kind} heatmap of ${map.route}`}
        />
      </div>
    </div>
  );
}
