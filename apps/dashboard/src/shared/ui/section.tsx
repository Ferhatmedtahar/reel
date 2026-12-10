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
    <section className="flex flex-col gap-3 rounded-2xl border-2 border-line bg-raised p-5 shadow-neo">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {IconCmp ? (
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-accent-soft text-accent-ink">
              <IconCmp size={18} stroke={2} aria-hidden="true" />
            </span>
          ) : null}
          <h2 className="text-base font-bold">{title}</h2>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
