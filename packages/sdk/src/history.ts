/**
 * Calls `onChange` after every client-side navigation: pushState, replaceState and back/forward.
 * Returns a function that undoes everything. The host app's own history calls always run first and
 * their return values are untouched.
 */
export function watchNavigation(onChange: () => void): () => void {
  const h = globalThis.history;
  const w = globalThis.window;
  const { pushState, replaceState } = h;

  const wrap = (original: History['pushState']): History['pushState'] =>
    function (this: History, ...args) {
      const result = original.apply(this, args);
      try {
        onChange();
      } catch {
        // never throw into the host app
      }
      return result;
    };
  const patchedPush = wrap(pushState);
  const patchedReplace = wrap(replaceState);
  h.pushState = patchedPush;
  h.replaceState = patchedReplace;
  const onPop = () => onChange();
  w.addEventListener('popstate', onPop);

  return () => {
    // Only restore what is still ours: another library may have wrapped us since.
    if (h.pushState === patchedPush) h.pushState = pushState;
    if (h.replaceState === patchedReplace) h.replaceState = replaceState;
    w.removeEventListener('popstate', onPop);
  };
}
