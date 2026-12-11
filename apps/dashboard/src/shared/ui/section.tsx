import type { Icon } from '@tabler/icons-react';
import type { ReactNode } from 'react';

/** A titled card on settings-style pages. */
export function Section({
  title,
  action,
  icon: IconCmp,
  children,
}: {
  title: string;
  action?: ReactNode;
  icon?: Icon;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-raised p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {IconCmp ? (
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-sunken text-muted">
              <IconCmp size={16} stroke={1.75} aria-hidden="true" />
            </span>
          ) : null}
          <h2 className="text-sm font-semibold">{title}</h2>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
