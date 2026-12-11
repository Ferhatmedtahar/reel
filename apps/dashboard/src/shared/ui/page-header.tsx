import type { Icon } from '@tabler/icons-react';
import type { ReactNode } from 'react';

/** Page title block: muted icon, title, optional action on the right. */
export function PageHeader({
  icon: IconCmp,
  title,
  action,
}: {
  icon?: Icon;
  title: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          {IconCmp ? (
            <IconCmp size={20} stroke={1.75} aria-hidden="true" className="text-muted" />
          ) : null}
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        </div>
        {action}
      </div>
    </header>
  );
}
