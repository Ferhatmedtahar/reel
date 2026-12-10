import type { Icon } from '@tabler/icons-react';
import type { ReactNode } from 'react';

/** Page title block: icon tile, title, optional action on the right. */
export function PageHeader({
  icon: IconCmp,
  title,
  action,
}: {
  icon: Icon;
  title: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-accent text-on-accent shadow-neo-sm">
          <IconCmp size={22} stroke={2} aria-hidden="true" />
        </span>
        <h1 className="text-xl font-extrabold tracking-tight">{title}</h1>
      </div>
      {action}
    </header>
  );
}
