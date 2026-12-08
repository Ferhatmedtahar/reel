/**
 * Tiny user agent reader. We keep only coarse names (device class, browser, OS), never the raw string
 * or versions (brief section 9, layer 2).
 */
export interface ParsedUserAgent {
  device: 'mobile' | 'tablet' | 'desktop';
  browser: string;
  os: string;
}

const BOT =
  /bot\b|crawl|spider|slurp|headless|phantomjs|puppeteer|playwright|lighthouse|facebookexternalhit|preview|monitor|uptime|pingdom|gtmetrix|python-requests|go-http-client|java\/|okhttp|axios|node-fetch|undici/i;

export function isBot(userAgent: string | undefined): boolean {
  return !userAgent || BOT.test(userAgent);
}

export function parseUserAgent(ua: string | undefined): ParsedUserAgent {
  const s = ua ?? '';
  let browser = 'Other';
  if (/Edg(e|A|iOS)?\//.test(s)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(s)) browser = 'Opera';
  else if (/Firefox\/|FxiOS\//.test(s)) browser = 'Firefox';
  else if (/Chrome\/|CriOS\//.test(s)) browser = 'Chrome';
  else if (/Safari\//.test(s)) browser = 'Safari';

  let os = 'Other';
  if (/Windows/.test(s)) os = 'Windows';
  else if (/Android/.test(s)) os = 'Android';
  else if (/iPhone|iPad|iPod/.test(s)) os = 'iOS';
  else if (/Mac OS X|Macintosh/.test(s)) os = 'macOS';
  else if (/CrOS/.test(s)) os = 'ChromeOS';
  else if (/Linux|X11/.test(s)) os = 'Linux';

  let device: ParsedUserAgent['device'] = 'desktop';
  if (/iPad|Tablet/.test(s) || (/Android/.test(s) && !/Mobile/.test(s))) device = 'tablet';
  else if (/Mobi|iPhone|iPod|Android/.test(s)) device = 'mobile';

  return { device, browser, os };
}
