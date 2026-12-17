import type { AssistantChat } from '@app/shared';
import {
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconMessagePlus,
  IconPin,
  IconPinnedOff,
  IconTrash,
} from '@tabler/icons-react';
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { LogoMark } from '../../shared/ui/logo.tsx';
import { useChats, useDeleteChat, usePinnedChats, useSetPinned } from './api.ts';

const ROW_BUTTON =
  'flex size-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-sunken hover:text-ink focus-visible:opacity-100';

/** Two-step delete: the first click arms the button for a few seconds, the second deletes. */
function DeleteButton({ chat, active }: { chat: AssistantChat; active: boolean }) {
  const del = useDeleteChat();
  const navigate = useNavigate();
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  if (armed) {
    return (
      <button
        type="button"
        disabled={del.isPending}
        aria-label={`Confirm: delete "${chat.title}"`}
        onClick={() =>
          del.mutate(chat.id, {
            onSuccess: () => {
              if (active) navigate('/assistant', { replace: true });
            },
          })
        }
        className="flex h-7 shrink-0 items-center rounded-md bg-accent-soft px-2 text-xs font-medium text-accent-ink"
      >
        Delete?
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-label={`Delete "${chat.title}"`}
      title="Delete"
      onClick={() => setArmed(true)}
      className={`${ROW_BUTTON} opacity-0 group-hover:opacity-100`}
    >
      <IconTrash size={14} stroke={1.75} aria-hidden="true" />
    </button>
  );
}

function PinButton({ chat }: { chat: AssistantChat }) {
  const pin = useSetPinned();
  const label = chat.pinned ? `Unpin "${chat.title}"` : `Pin "${chat.title}"`;
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={chat.pinned}
      title={chat.pinned ? 'Unpin' : 'Pin'}
      disabled={pin.isPending}
      onClick={() => pin.mutate({ id: chat.id, pinned: !chat.pinned })}
      className={`${ROW_BUTTON} ${chat.pinned ? 'text-accent-ink' : 'opacity-0 group-hover:opacity-100'}`}
    >
      {chat.pinned ? (
        <IconPinnedOff size={14} stroke={1.75} aria-hidden="true" />
      ) : (
        <IconPin size={14} stroke={1.75} aria-hidden="true" />
      )}
    </button>
  );
}

function ChatRow({ chat, activeId }: { chat: AssistantChat; activeId?: string }) {
  return (
    <li className="group flex items-center gap-0.5">
      <NavLink
        to={`/assistant/${chat.id}`}
        title={chat.title}
        className={({ isActive }) =>
          `min-w-0 flex-1 truncate rounded-md px-2.5 py-1.5 text-sm transition-colors ${isActive ? 'bg-accent-soft font-medium text-ink' : 'text-muted hover:bg-sunken hover:text-ink'}`
        }
      >
        {chat.title}
      </NavLink>
      <PinButton chat={chat} />
      <DeleteButton chat={chat} active={chat.id === activeId} />
    </li>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h2 className="px-2.5 text-[11px] font-medium uppercase tracking-wide text-muted">{title}</h2>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </section>
  );
}

function EmptyHistory() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-10 text-center">
      <span className="opacity-60 grayscale-[30%]">
        <LogoMark size={44} />
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-ink">No chats yet</p>
        <p className="text-xs leading-relaxed text-muted">
          Your questions about this project will show up here.
        </p>
      </div>
    </div>
  );
}

/** Chats of the current project: pinned first, then the rest by last activity. */
export function History({
  projectId,
  activeId,
  onCollapse,
}: {
  projectId: string;
  activeId?: string;
  /** Desktop only: folds the list into a rail. */
  onCollapse?: () => void;
}) {
  const chats = useChats(projectId);
  const pinned = usePinnedChats(projectId);
  const navigate = useNavigate();
  const recent = chats.data?.pages.flatMap((p) => p.items) ?? [];
  const pins = pinned.data?.items ?? [];
  const loading = chats.isPending || pinned.isPending;
  const error = chats.error ?? pinned.error;

  return (
    <nav aria-label="Chats" className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => navigate('/assistant')}
          className="btn btn-quiet inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium"
        >
          <IconMessagePlus size={16} stroke={1.75} aria-hidden="true" />
          New chat
        </button>
        {onCollapse ? (
          <button
            type="button"
            onClick={onCollapse}
            aria-label="Hide chats"
            title="Hide chats"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
          >
            <IconLayoutSidebarLeftCollapse size={18} stroke={1.75} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden px-1 pb-2">
        {loading ? (
          <div role="status" aria-label="Loading chats" className="flex flex-col gap-1.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-8 animate-pulse rounded-md bg-sunken" />
            ))}
          </div>
        ) : error ? (
          <p role="alert" className="px-1 text-xs text-accent-ink">
            Could not load chats. {error.message}
          </p>
        ) : pins.length === 0 && recent.length === 0 ? (
          <EmptyHistory />
        ) : (
          <>
            {pins.length > 0 ? (
              <Group title="Pinned">
                {pins.map((c) => (
                  <ChatRow key={c.id} chat={c} activeId={activeId} />
                ))}
              </Group>
            ) : null}
            {recent.length > 0 ? (
              <Group title="Recent">
                {recent.map((c) => (
                  <ChatRow key={c.id} chat={c} activeId={activeId} />
                ))}
              </Group>
            ) : null}
            {chats.hasNextPage ? (
              <button
                type="button"
                onClick={() => void chats.fetchNextPage()}
                disabled={chats.isFetchingNextPage}
                className="w-full rounded-md px-2 py-1.5 text-xs text-muted hover:bg-sunken hover:text-ink"
              >
                {chats.isFetchingNextPage ? 'Loading…' : 'Older chats'}
              </button>
            ) : null}
          </>
        )}
      </div>
    </nav>
  );
}

/** The folded list: a thin rail with "show chats" and "new chat". */
export function HistoryRail({ onExpand }: { onExpand: () => void }) {
  const navigate = useNavigate();
  return (
    <nav aria-label="Chats" className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={onExpand}
        aria-label="Show chats"
        title="Show chats"
        className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
      >
        <IconLayoutSidebarLeftExpand size={18} stroke={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => navigate('/assistant')}
        aria-label="New chat"
        title="New chat"
        className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
      >
        <IconMessagePlus size={18} stroke={1.75} aria-hidden="true" />
      </button>
    </nav>
  );
}
