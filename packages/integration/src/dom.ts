import { Window } from 'happy-dom';

/**
 * A browser-like page for the SDK, installed on `globalThis`. We do not use the happy-dom test
 * environment here because it also replaces Request, Response and Headers, which would change how the
 * server under test behaves (for one, it hides Set-Cookie). Node's own fetch classes stay in place.
 */
export function installDom(url = 'https://shop.test/') {
  const win = new Window({ url });
  const define = (name: string, value: unknown) =>
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  define('window', win);
  define('document', win.document);
  define('location', win.location);
  define('history', win.history);
  define('localStorage', win.localStorage);
  define('navigator', win.navigator);
  define('MutationObserver', win.MutationObserver);
  define('innerWidth', 1280);
  define('innerHeight', 800);
  define('addEventListener', win.addEventListener.bind(win));
  define('removeEventListener', win.removeEventListener.bind(win));
  return {
    win,
    setUrl: (next: string) => win.happyDOM.setURL(next),
    /** Fire a window event such as `pagehide` or `popstate`. */
    fire: (type: string) => win.dispatchEvent(new win.Event(type)),
    setBeacon: (fn: (url: string, data: Blob) => boolean) =>
      Object.defineProperty(win.navigator, 'sendBeacon', { value: fn, configurable: true }),
  };
}
