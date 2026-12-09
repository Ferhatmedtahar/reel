import type { EraseResult, UserDetail } from '@app/shared';
import { useState } from 'react';
import { Button } from '../../shared/ui/button.tsx';
import { useErasePerson } from './api.ts';

/**
 * Deletes one person's data after the admin types the exact id. A user id covers every device the person used;
 * an anonymous visitor is erased on its own. Only counts are shown afterwards.
 */
export function ErasePerson({
  person,
  projectId,
  anonymize,
  onErased,
}: {
  person: UserDetail;
  projectId: string;
  anonymize: boolean;
  /** The page shows the result: this person no longer exists, so the page cannot keep rendering them. */
  onErased: (result: EraseResult) => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const erase = useErasePerson();

  // The raw id the admin must type. Shown only when "Hide people" is off.
  const target = person.userId ?? person.anonId;
  const scope = person.userId ? { userId: person.userId } : { anonId: person.anonId };
  const confirmed = typed === target;

  if (!open) {
    return (
      <Button variant="quiet" onClick={() => setOpen(true)}>
        Delete this person&apos;s data
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-sunken p-4">
      <p className="text-sm">
        This deletes every visit, session, event, error and recording of this person in this
        project. It cannot be undone.
      </p>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">
          Type the {person.userId ? 'user id' : 'visitor id'} to confirm
          {anonymize ? ' (turn off "Hide people" to see it)' : `: ${target}`}
        </span>
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="h-9 rounded-lg bg-raised px-3 text-sm text-ink"
          aria-invalid={typed.length > 0 && !confirmed}
        />
      </label>
      {erase.isError ? (
        <p role="alert" className="text-sm text-accent-ink">
          Could not delete: {erase.error.message}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          variant="primary"
          disabled={!confirmed || erase.isPending}
          onClick={() => erase.mutate({ projectId, ...scope }, { onSuccess: onErased })}
        >
          {erase.isPending ? 'Deleting...' : 'Delete data'}
        </Button>
        <Button
          variant="quiet"
          disabled={erase.isPending}
          onClick={() => {
            setOpen(false);
            setTyped('');
            erase.reset();
          }}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
