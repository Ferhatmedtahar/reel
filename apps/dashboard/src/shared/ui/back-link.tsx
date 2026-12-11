import { IconArrowLeft } from '@tabler/icons-react';
import { Link, useLocation, useNavigate } from 'react-router';

/**
 * Back button for detail pages. Goes back in history when the visitor came from inside the app (so a session
 * opened from a user page returns to that user page); on a fresh tab it goes to `to`, the parent list.
 */
export function BackLink({ to, label }: { to: string; label: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const hasHistory = location.key !== 'default';
  return (
    <Link
      to={to}
      onClick={(e) => {
        if (!hasHistory || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        void navigate(-1);
      }}
      className="inline-flex h-8 w-fit items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted transition-colors hover:bg-sunken hover:text-ink"
    >
      <IconArrowLeft size={14} stroke={2} aria-hidden="true" />
      {hasHistory ? 'Back' : label}
    </Link>
  );
}
