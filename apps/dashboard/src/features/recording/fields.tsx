import { IconX } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { Button } from '../../shared/ui/button.tsx';
import { Switch } from '../../shared/ui/switch.tsx';

const input =
  'h-9 rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted focus:border-line-strong';

/** A setting row: what it does on the left, the control on the right. */
export function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
      </div>
      <Switch aria-label={label} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

/**
 * A whole number between min and max. Typing is free; the value is applied when it is valid, and an invalid
 * entry is flagged instead of being silently replaced.
 */
export function NumberField({
  label,
  hint,
  value,
  onChange,
  min,
  max,
  suffix,
  scale = 1,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  suffix?: string;
  /** The stored number is `shown / scale` (e.g. 100 shows 0.25 as 25). */
  scale?: number;
}) {
  const shown = Math.round(value * scale);
  const [text, setText] = useState(String(shown));
  const n = Number(text);
  const valid = text.trim() !== '' && Number.isInteger(n) && n >= min && n <= max;
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <span className="flex items-center gap-2">
        <input
          inputMode="numeric"
          value={String(Number(text) === shown && valid ? shown : text)}
          aria-invalid={!valid}
          onChange={(e) => {
            setText(e.target.value);
            const v = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isInteger(v) && v >= min && v <= max) {
              onChange(v / scale);
            }
          }}
          className={`${input} w-24 aria-[invalid=true]:border-accent`}
        />
        {suffix ? <span className="text-sm text-muted">{suffix}</span> : null}
      </span>
      {!valid ? (
        <span role="alert" className="text-xs text-accent-ink">
          Use a whole number from {min} to {max}.
        </span>
      ) : hint ? (
        <span className="text-xs text-muted">{hint}</span>
      ) : null}
    </label>
  );
}

/** A list of short strings (URL patterns, selectors, event names): add one at a time, remove with the x. */
export function ListEditor({
  label,
  hint,
  items,
  onChange,
  placeholder,
  max,
}: {
  label: string;
  hint?: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
  max: number;
}) {
  const [text, setText] = useState('');
  const value = text.trim();
  const duplicate = items.includes(value);
  const full = items.length >= max;
  const add = () => {
    if (!value || duplicate || full) return;
    onChange([...items, value]);
    setText('');
  };
  return (
    <div className="flex flex-col gap-2">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          aria-label={`Add to ${label}`}
          value={text}
          maxLength={200}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          className={`${input} min-w-0 flex-1`}
        />
        <Button type="submit" disabled={!value || duplicate || full}>
          Add
        </Button>
      </form>
      {duplicate ? <p className="text-xs text-muted">Already in the list.</p> : null}
      {full ? <p className="text-xs text-muted">At most {max} entries.</p> : null}
      {items.length === 0 ? (
        <p className="text-xs text-muted">None.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {items.map((item) => (
            <li
              key={item}
              className="flex max-w-full items-center gap-1 rounded-md border border-line bg-sunken py-0.5 pl-2 pr-1 font-mono text-xs"
            >
              <span className="truncate">{item}</span>
              <button
                type="button"
                aria-label={`Remove ${item}`}
                onClick={() => onChange(items.filter((i) => i !== item))}
                className="rounded p-0.5 text-muted hover:text-ink"
              >
                <IconX size={12} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Group({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-5">{children}</div>;
}
