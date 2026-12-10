import { isAccentId } from '@app/shared';
import { useEffect, useRef } from 'react';
import { useAccent } from '../../shared/state/accent.ts';
import { usePreferences, useSavePreference } from './api.ts';

/** The accent picker's behaviour: change instantly on screen, then save to the server. */
export function useAccentPreference() {
  const { accent, setAccent } = useAccent();
  const save = useSavePreference();
  return {
    accent,
    setAccent(next: Parameters<typeof setAccent>[0]) {
      setAccent(next);
      save.mutate({ key: 'accent', value: next });
    },
  };
}

/** Once per sign-in, adopt the accent saved on the server, so it follows the admin across browsers. */
export function AccentSync() {
  const prefs = usePreferences();
  const adopted = useRef(false);
  useEffect(() => {
    const saved = prefs.data?.accent;
    if (adopted.current || !saved || !isAccentId(saved)) return;
    adopted.current = true;
    if (useAccent.getState().accent !== saved) useAccent.getState().setAccent(saved);
  }, [prefs.data]);
  return null;
}
