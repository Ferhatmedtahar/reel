import { createHash, timingSafeEqual } from 'node:crypto';

/** An OAuth error in RFC 6749 shape. `redirect` is true when it may be sent back to the client's redirect URI. */
export class OAuthError extends Error {
  constructor(
    readonly error:
      | 'invalid_request'
      | 'invalid_client'
      | 'invalid_grant'
      | 'unauthorized_client'
      | 'unsupported_grant_type'
      | 'invalid_scope'
      | 'invalid_target'
      | 'invalid_redirect_uri'
      | 'invalid_client_metadata'
      | 'access_denied',
    readonly description: string,
    readonly status: 400 | 401 = 400,
  ) {
    super(description);
  }

  toJSON() {
    return { error: this.error, error_description: this.description };
  }
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const FORBIDDEN_SCHEMES = new Set([
  'javascript:',
  'data:',
  'file:',
  'vbscript:',
  'blob:',
  'about:',
]);

/**
 * OAuth 2.1 redirect URI rules: https anywhere; http only to the loopback interface (CLI and desktop clients);
 * private-use schemes (`com.example.app:/cb`, `cursor://…`) for native apps; never a fragment.
 */
export function isAllowedRedirectUri(raw: string): boolean {
  if (raw.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.hash) return false;
  if (url.protocol === 'https:') return true;
  if (url.protocol === 'http:') return LOOPBACK.has(url.hostname);
  if (FORBIDDEN_SCHEMES.has(url.protocol)) return false;
  return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol);
}

/** PKCE S256: base64url(sha256(verifier)) must equal the challenge. Constant-time compare. */
export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  const computed = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
  const expected = Buffer.from(challenge);
  return computed.length === expected.length && timingSafeEqual(computed, expected);
}

/** Prefixes make each credential type recognisable to people and secret scanners. */
export const TOKEN_PREFIX = {
  access: 'mcp_at_',
  refresh: 'mcp_rt_',
  pat: 'pat_',
  code: 'mcp_code_',
};
