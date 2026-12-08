import { useEffect, useRef } from 'react';
import { useScope } from '../../shared/state/scope.ts';
import { usePreferences } from '../preferences/api.ts';

/** Once per sign-in, adopt the default range saved on the server. Mount it once in the app shell. */
export function RangeSync() {
  const prefs = usePreferences();
  const adopted = useRef(false);
  useEffect(() => {
    const saved = prefs.data?.default_range;
    if (adopted.current || !saved) return;
    adopted.current = true;
    useScope.getState().setRange(saved);
  }, [prefs.data]);
  return null;
}
