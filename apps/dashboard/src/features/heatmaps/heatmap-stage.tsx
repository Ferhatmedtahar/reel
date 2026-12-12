import type { Heatmap, HeatmapSnapshot } from '@app/shared';
import { Replayer } from '@rrweb/replay';
import '@rrweb/replay/dist/style.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadRecording, useManifest } from '../sessions/api.ts';
import { mergeChunks } from '../sessions/replay-model.ts';
import { cellRects, heightForCells, NOMINAL_WIDTH, rgbOf, scrollRects } from './heat-model.ts';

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
  | { status: 'ready'; width: number; height: number };

/**
 * A frozen frame of a real recording of this route: the replayer is paused just after the pageview, and its
 * iframe is stretched to the full document height so document-relative cells line up. The live page is never
 * loaded (it would break on auth and CSP).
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
        // Let the frame apply, then measure the whole document and stretch the iframe to it.
        requestAnimationFrame(() => {
          if (!player || ctl.signal.aborted) return;
          const doc = player.iframe.contentDocument?.documentElement;
          const width = Number(player.iframe.width) || doc?.clientWidth || snapW || 1280;
          const height = Math.max(doc?.scrollHeight ?? 0, Number(player.iframe.height) || 0, 600);
          player.iframe.setAttribute('height', String(height));
          player.iframe.style.height = `${height}px`;
          player.iframe.style.pointerEvents = 'none';
          player.wrapper.style.height = `${height}px`;
          setState({ status: 'ready', width, height });
        });
      })
      .catch(() => {
        if (!ctl.signal.aborted) setState({ status: 'failed' });
      });
    return () => {
      ctl.abort();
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

/** The page (a frozen recording, or a plain grid) with the heat overlay on top, scaled to fit the width. */
export function HeatmapStage({ map }: { map: Heatmap }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [avail, setAvail] = useState(0);
  const backdrop = useBackdrop(host, map.snapshot);

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail(el.clientWidth));
    ro.observe(el);
    setAvail(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const width = backdrop.status === 'ready' ? backdrop.width : NOMINAL_WIDTH[map.viewport];
  const height =
    backdrop.status === 'ready'
      ? backdrop.height
      : heightForCells(map.cells, map.kind === 'scroll' ? 3000 : 900);
  const scale = avail > 0 ? Math.min(1, avail / width) : 1;

  useEffect(() => {
    if (canvasRef.current) draw(canvasRef.current, map, width, height);
  }, [map, width, height]);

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
      <div
        className="relative overflow-hidden rounded-xl bg-sunken"
        style={{ width: width * scale, height: height * scale }}
      >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{ width, height, transform: `scale(${scale})` }}
        >
          <div ref={setHost} className="pointer-events-none absolute inset-0" aria-hidden="true" />
          <canvas
            ref={canvasRef}
            className="pointer-events-none absolute left-0 top-0"
            style={{ width, height }}
            role="img"
            aria-label={`${map.kind} heatmap of ${map.route}`}
          />
        </div>
      </div>
    </div>
  );
}
