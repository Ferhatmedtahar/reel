import type { AssistantAttachment, AssistantStatus } from '@app/shared';
import { IconArrowUp, IconPaperclip, IconPlayerStopFilled } from '@tabler/icons-react';
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link } from 'react-router';
import { GlowFrame } from '../../shared/ui/glow-frame.tsx';
import { GooeyChips } from '../../shared/ui/gooey-chips.tsx';
import { Select } from '../../shared/ui/select.tsx';
import { ACCEPT, prepareFiles, type PendingFile } from './attachments.ts';

const BLOCKED: Record<NonNullable<AssistantStatus['blocker']>, string> = {
  disabled: 'The assistant is turned off.',
  no_key: 'Add a Gemini or Claude API key to start.',
  no_models: 'Allow at least one model to start.',
};

interface Props {
  status: AssistantStatus | undefined;
  model: string;
  onModelChange: (model: string) => void;
  streaming: boolean;
  onSend: (message: string, attachments: AssistantAttachment[]) => boolean;
  onStop: () => void;
  /** Text to put in the box (a suggestion the admin picked), with a counter so the same text can be set twice. */
  prefill?: { text: string; n: number };
  autoFocus?: boolean;
}

/**
 * The message box. Limits mirror the server's (it enforces them too): characters, attachment count, sizes
 * and types. Disabled, with the reason and a link to Settings, while the assistant is not set up.
 */
export function Composer({
  status,
  model,
  onModelChange,
  streaming,
  onSend,
  onStop,
  prefill,
  autoFocus,
}: Props) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const ready = status?.ready === true;
  const max = status?.limits.maxInputChars ?? 4000;
  const maxFiles = status?.limits.maxAttachments ?? 3;
  const over = text.length > max;
  const canSend = ready && !streaming && !busy && !over && text.trim().length > 0;

  useEffect(() => {
    if (!prefill) return;
    setText(prefill.text.slice(0, max));
    area.current?.focus();
  }, [prefill, max]);

  // Object URLs for previews are released when a chip goes away or the box unmounts.
  const filesRef = useRef(files);
  filesRef.current = files;
  useEffect(
    () => () => {
      for (const f of filesRef.current) if (f.preview) URL.revokeObjectURL(f.preview);
    },
    [],
  );

  const add = async (list: File[]) => {
    if (list.length === 0) return;
    setFileError(null);
    setBusy(true);
    try {
      const prepared = await prepareFiles(list, files.length);
      setFiles((f) => [...f, ...prepared]);
    } catch (err) {
      setFileError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = (id: string) => {
    setFiles((list) => {
      const gone = list.find((f) => f.id === id);
      if (gone?.preview) URL.revokeObjectURL(gone.preview);
      return list.filter((f) => f.id !== id);
    });
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    if (
      onSend(
        text.trim(),
        files.map((f) => f.attachment),
      )
    ) {
      for (const f of files) if (f.preview) URL.revokeObjectURL(f.preview);
      setText('');
      setFiles([]);
      setFileError(null);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = [...e.clipboardData.files];
    if (pasted.length === 0) return;
    e.preventDefault();
    void add(pasted);
  };

  const placeholder = !status
    ? 'Loading…'
    : ready
      ? 'Ask about errors, sessions, pages or people…'
      : BLOCKED[status.blocker ?? 'disabled'];

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-2">
      <GlowFrame active={streaming}>
        <div
          className={`flex flex-col gap-2 rounded-2xl border bg-raised p-2.5 shadow-sm transition-colors focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--glow-soft)] ${over ? 'border-accent' : 'border-line'} ${ready ? '' : 'opacity-70'}`}
        >
          <GooeyChips
            chips={files.map((f) => ({
              id: f.id,
              name: f.attachment.name,
              kind: f.attachment.type.startsWith('image/') ? 'image' : 'file',
              preview: f.preview,
            }))}
            onRemove={remove}
          />
          <label htmlFor="assistant-input" className="sr-only">
            Message
          </label>
          <textarea
            id="assistant-input"
            ref={area}
            rows={1}
            value={text}
            maxLength={max}
            disabled={!ready}
            autoFocus={autoFocus}
            placeholder={placeholder}
            aria-describedby="assistant-input-help"
            // The card shows focus (border + glow); the global focus ring would draw a second box inside it.
            style={{ outline: 'none' }}
            // Keep writing-assistant extensions out of a box that may hold user data.
            data-gramm="false"
            data-gramm_editor="false"
            data-enable-grammarly="false"
            spellCheck
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            className="max-h-60 min-h-11 w-full resize-none bg-transparent px-2 py-1.5 text-sm text-ink outline-none [field-sizing:content] placeholder:text-muted disabled:cursor-not-allowed"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => picker.current?.click()}
                disabled={!ready || streaming || busy || files.length >= maxFiles}
                aria-label={`Attach screenshots or files (up to ${maxFiles})`}
                title={`Attach screenshots or files (up to ${maxFiles}). You can also paste a screenshot.`}
                className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-40"
              >
                <IconPaperclip size={18} stroke={1.75} aria-hidden="true" />
              </button>
              <input
                ref={picker}
                type="file"
                accept={ACCEPT}
                multiple
                hidden
                onChange={(e) => {
                  void add([...(e.target.files ?? [])]);
                  e.target.value = '';
                }}
              />
              {status && status.models.length > 0 ? (
                <Select
                  label="Model"
                  value={model}
                  options={status.models.map((m) => ({ value: m.id, label: m.id }))}
                  onValueChange={onModelChange}
                  className="h-8 max-w-48 border-transparent bg-transparent text-xs"
                />
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {text.length > max * 0.8 ? (
                <span className={`text-xs tabular-nums ${over ? 'text-accent-ink' : 'text-muted'}`}>
                  {text.length.toLocaleString()} / {max.toLocaleString()}
                </span>
              ) : null}
              {streaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop the reply"
                  className="flex size-9 items-center justify-center rounded-full bg-ink text-surface transition-transform active:scale-95"
                >
                  <IconPlayerStopFilled size={14} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label="Send"
                  className="flex size-9 items-center justify-center rounded-full bg-accent text-on-accent transition-transform active:scale-95 disabled:opacity-35"
                >
                  <IconArrowUp size={18} stroke={2.25} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </GlowFrame>
      <p id="assistant-input-help" className="min-h-4 px-1 text-xs text-muted">
        {fileError ? (
          <span role="alert" className="text-accent-ink">
            {fileError}
          </span>
        ) : status && !ready ? (
          <>
            {BLOCKED[status.blocker ?? 'disabled']}{' '}
            <Link
              to="/settings"
              className="font-medium text-accent-ink underline underline-offset-2"
            >
              Open Settings
            </Link>
          </>
        ) : (
          'Enter to send, Shift+Enter for a new line. Replies can be wrong: check the linked sessions.'
        )}
      </p>
    </form>
  );
}
