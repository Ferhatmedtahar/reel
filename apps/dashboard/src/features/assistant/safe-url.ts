export type SafeLink = { kind: 'internal'; to: string } | { kind: 'external'; href: string } | null;

/**
 * Decides what a link in an assistant reply may become. Replies are untrusted (they can echo visitor data), so:
 * - a dashboard path or a URL on this origin opens in the app;
 * - any other `https:` URL opens in a new tab;
 * - everything else (`javascript:`, `data:`, `http:`, protocol-relative, credentials in the URL...) is not a link.
 */
export function safeLink(raw: string | undefined | null, origin: string): SafeLink {
  if (!raw) return null;
  const href = raw.trim();
  if (href.length === 0 || href.length > 2048) return null;
  // Control characters and backslashes are used to smuggle schemes past naive checks.
  for (let i = 0; i < href.length; i++) {
    const c = href.charCodeAt(i);
    if (c < 0x20 || c === 0x7f || c === 0x5c) return null;
  }
  if (href.startsWith('/') && !href.startsWith('//')) {
    return { kind: 'internal', to: href };
  }
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.origin === origin && (url.protocol === 'https:' || url.protocol === 'http:')) {
    return { kind: 'internal', to: `${url.pathname}${url.search}${url.hash}` };
  }
  if (url.protocol === 'https:') return { kind: 'external', href: url.href };
  return null;
}
