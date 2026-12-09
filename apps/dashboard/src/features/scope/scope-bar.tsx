import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { RANGES, useScope, type Range } from '../../shared/state/scope.ts';
import { useSavePreference } from '../preferences/api.ts';
import { useAnonymize } from '../privacy/api.ts';
import { Select } from '../../shared/ui/select.tsx';
import { useProjectList } from './project-gate.tsx';

/** Project switcher and date range. The range is saved as the admin's default (server side). */
export function ScopeBar() {
  const { list } = useProjectList();
  const { projectId, range, setProjectId, setRange } = useScope();
  const save = useSavePreference();
  const anonymize = useAnonymize();
  const current = list.find((p) => p.id === projectId) ?? list[0];

  return (
    <div className="flex flex-wrap items-center gap-2">
      {list.length > 0 ? (
        <Select
          label="Project"
          value={current?.id ?? ''}
          options={list.map((p) => ({ value: p.id, label: p.name }))}
          onValueChange={setProjectId}
        />
      ) : null}
      <ToggleGroup
        aria-label="Date range"
        value={[range]}
        onValueChange={(v) => {
          const next = v[0] as Range | undefined;
          if (!next) return;
          setRange(next);
          save.mutate({ key: 'default_range', value: next });
        }}
        className="flex gap-1 rounded-lg border-2 border-line bg-raised p-1"
      >
        {RANGES.map((r) => (
          <Toggle
            key={r}
            value={r}
            className="h-7 rounded-md px-2.5 text-xs font-medium text-muted hover:text-ink data-[pressed]:bg-accent data-[pressed]:text-on-accent"
          >
            {r}
          </Toggle>
        ))}
      </ToggleGroup>
      <Toggle
        aria-label="Hide people"
        title="Shows people as hashed labels and hides ids on every page. Saved for you."
        pressed={anonymize}
        onPressedChange={(v) => save.mutate({ key: 'anonymize_view', value: v })}
        className="h-9 rounded-lg border-2 border-line bg-raised px-3 text-xs font-medium text-muted hover:text-ink data-[pressed]:bg-accent data-[pressed]:text-on-accent"
      >
        Hide people
      </Toggle>
    </div>
  );
}
