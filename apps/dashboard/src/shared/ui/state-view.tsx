import { IconAlertTriangle, IconInbox, type Icon } from '@tabler/icons-react';
import type { ReactNode } from 'react';

interface Props {
  title: string;
  description?: string;
  action?: ReactNode;
  tone?: 'neutral' | 'error';
  icon?: Icon;
}

/** Used for idle, empty and error. One shape so every page looks the same when there is nothing to show. */
export function StateView({ title, description, action, tone = 'neutral', icon }: Props) {
  const IconCmp = icon ?? (tone === 'error' ? IconAlertTriangle : IconInbox);
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="flex h-full min-h-64 flex-col items-center justify-center gap-2 px-6 text-center"
    >
      <span
        className={`mb-1 flex size-11 items-center justify-center rounded-xl border ${tone === 'error' ? 'border-accent/40 bg-accent-soft text-accent-ink shadow-[0_0_24px_-4px_var(--glow)]' : 'border-line bg-sunken text-muted'}`}
      >
        <IconCmp size={22} stroke={1.5} aria-hidden="true" />
      </span>
      <p className={`text-sm font-semibold ${tone === 'error' ? 'text-accent-ink' : ''}`}>
        {title}
      </p>
      {description ? <p className="max-w-sm text-sm text-muted">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
