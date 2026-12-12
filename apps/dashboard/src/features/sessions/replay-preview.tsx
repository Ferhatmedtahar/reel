import { PreviewCard } from '@base-ui/react/preview-card';
import { IconPlayerPlay, IconVideoOff } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../shared/api/client.ts';
import { useManifest } from './api.ts';
import { type RecordedEvent } from './replay-model.ts';

const W = 320;
const H = 200;
/** Show the page a moment in, after the first paint settles. */
const FRAME_AT_MS = 1500;

interface ThumbPlayer {
  pause(offset?: number): void;
  getMetaData(): { totalTime: number };
  destroy(): void;
  wrapper: HTMLElement;
}

/** Only the first recording chunk: enough for one frame, and small. Cached for the visit. */
function useFirstChunk(sessionId: string) {
  const manifest = useManifest(sessionId);
  const first = manifest.data?.available ? manifest.data.chunks[0] : undefined;
  const chunk = useQuery({
    queryKey: ['replay-preview', sessionId, first?.seq],
    enabled: first !== undefined,
    staleTime: Infinity,
    queryFn: ({ signal }) =>
      api<RecordedEvent[]>(
        'GET',
        `/api/sessions/${encodeURIComponent(sessionId)}/replay/${first!.seq}`,
        undefined,
        signal,
      ),
  });
  const none = manifest.isError || (manifest.data !== undefined && first === undefined);
  return { events: chunk.data, none: none || chunk.isError };
}

/** Scales the recorded page into the W x H box, centred, and freezes it a moment in. */
function showFrame(player: ThumbPlayer, root: HTMLElement, events: RecordedEvent[]) {
  // The meta event (type 4) holds the recorded viewport size.
  const meta = events.find((e) => e.type === 4)?.data as
    | { width?: number; height?: number }
    | undefined;
  const w = meta?.width ?? 1280;
  const h = meta?.height ?? 800;
  const scale = Math.min(W / w, H / h);
  player.wrapper.style.transform = `scale(${scale})`;
  player.wrapper.style.transformOrigin = 'top left';
  root.style.marginLeft = `${Math.max(0, (W - w * scale) / 2)}px`;
  player.pause(Math.min(FRAME_AT_MS, player.getMetaData().totalTime));
}

/** One still frame of a recording, scaled to fit W x H. Not interactive. */
function Frame({ sessionId }: { sessionId: string }) {
  const host = useRef<HTMLDivElement>(null);
  const { events, none } = useFirstChunk(sessionId);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el || !events || events.length < 2) return;
    let player: ThumbPlayer | undefined;
    let cancelled = false;
    // The player is loaded on first preview, so list pages do not ship rrweb up front.
    void Promise.all([import('@rrweb/replay'), import('@rrweb/replay/dist/style.css')]).then(
      ([{ Replayer }]) => {
        if (cancelled) return;
        el.replaceChildren();
        const root = document.createElement('div');
        el.appendChild(root);
        try {
          player = new Replayer(events as never[], {
            root,
            mouseTail: false,
            UNSAFE_replayCanvas: false,
            showWarning: false,
            triggerFocus: false,
          }) as unknown as ThumbPlayer;
        } catch {
          setFailed(true);
          return;
        }
        showFrame(player, root, events);
      },
      () => setFailed(true),
    );
    return () => {
      cancelled = true;
      player?.destroy();
    };
  }, [events]);

  if (none || failed || (events && events.length < 2)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-muted">
        <IconVideoOff size={22} stroke={1.75} aria-hidden="true" />
        No recording to preview
      </div>
    );
  }
  if (!events) {
    return (
      <div className="h-full animate-pulse bg-sunken" role="status" aria-label="Loading preview" />
    );
  }
  return (
    <div ref={host} className="pointer-events-none h-full overflow-hidden" aria-hidden="true" />
  );
}

/**
 * Small tile in a session row. Hover or focus it to see the first frame of the recording; click it to open
 * the session. The frame loads only when the card opens, one session at a time.
 */
export function SessionPreview({
  sessionId,
  recorded = true,
}: {
  sessionId: string;
  recorded?: boolean;
}) {
  const to = `/sessions/${encodeURIComponent(sessionId)}`;
  const tile = `flex h-9 w-14 items-center justify-center rounded-md border border-line ${recorded ? 'bg-accent-soft text-accent-ink' : 'bg-sunken text-muted'}`;
  if (!recorded) {
    return (
      <Link to={to} className={tile} aria-label="Open session (no recording)">
        <IconVideoOff size={16} stroke={2} aria-hidden="true" />
      </Link>
    );
  }
  return (
    <PreviewCard.Root>
      <PreviewCard.Trigger
        delay={200}
        render={<Link to={to} className={tile} aria-label="Open session, hover to preview" />}
      >
        <IconPlayerPlay size={16} stroke={2} aria-hidden="true" />
      </PreviewCard.Trigger>
      <PreviewCard.Portal>
        <PreviewCard.Positioner side="right" align="center" sideOffset={10} className="z-50">
          <PreviewCard.Popup
            className="overflow-hidden rounded-xl border border-line bg-raised shadow-popup transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0"
            style={{ width: W + 4, height: H + 4 }}
          >
            <Frame sessionId={sessionId} />
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  );
}
