import type { ReactNode } from 'react';

interface Props {
  title: string;
  description?: string;
  action?: ReactNode;
  tone?: 'neutral' | 'error';
}

/** Used for idle, empty and error. One shape so every page looks the same when there is nothing to show. */
export function StateView({ title, description, action, tone = 'neutral' }: Props) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="flex h-full min-h-64 flex-col items-center justify-center gap-2 px-6 text-center"
    >
      <p className={`text-base font-medium ${tone === 'error' ? 'text-accent-ink' : ''}`}>
        {title}
      </p>
      {description ? <p className="max-w-sm text-sm text-muted">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
