import type { Icon } from '@tabler/icons-react';
import type { ReactNode } from 'react';

/** Page title block: icon tile, title, one line of context, optional action on the right. */
export function PageHeader({
  icon: IconCmp,
  title,
  description,
  action,
}: {
  icon: Icon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border-2 border-line bg-accent text-on-accent shadow-neo">
          <IconCmp size={22} stroke={2} aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-xl font-extrabold tracking-tight">{title}</h1>
          <p className="mt-0.5 max-w-2xl text-sm text-muted">{description}</p>
        </div>
      </div>
      {action}
    </header>
  );
}
