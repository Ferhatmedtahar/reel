import type { AlertChannel, AlertChannels, AlertType } from '@app/shared';
import { Config } from '../../config/config.ts';
import { defineProvider } from '../../core/index.ts';

/** What every channel receives. The webhook gets it as JSON; Telegram gets `text`. */
export interface AlertPayload {
  event: AlertType;
  project: { id: string; name: string };
  issue: {
    id: string;
    title: string;
    status: string;
    count: number;
    usersAffected: number;
    firstSeen: number;
    lastSeen: number;
  } | null;
  route: string | null;
  /** Dashboard link to the issue (or the project). */
  url: string;
  text: string;
  sentAt: number;
}

export interface AlertSender {
  configured(): AlertChannels;
  send(channel: AlertChannel, payload: AlertPayload): Promise<void>;
}

const TIMEOUT_MS = 5000;

async function post(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

/** Real senders. Tests replace this provider with a fake. */
export const AlertSenderProvider = defineProvider<AlertSender>('AlertSender', (inject) => {
  const config = inject(Config);
  return {
    configured: () => ({
      webhook: !!config.ALERT_WEBHOOK_URL,
      telegram: !!config.TELEGRAM_BOT_TOKEN && !!config.TELEGRAM_CHAT_ID,
    }),
    async send(channel, payload) {
      if (channel === 'webhook' && config.ALERT_WEBHOOK_URL) {
        await post(config.ALERT_WEBHOOK_URL, payload);
      } else if (channel === 'telegram' && config.TELEGRAM_BOT_TOKEN && config.TELEGRAM_CHAT_ID) {
        // The token is part of the URL, so errors must never echo it: only the status is kept.
        await post(`https://api.telegram.org/bot${config.TELEGRAM_BOT_TOKEN}/sendMessage`, {
          chat_id: config.TELEGRAM_CHAT_ID,
          text: payload.text,
          disable_web_page_preview: true,
        });
      }
    },
  };
});

/** Retry waits between attempts: three tries in total. Tests override it with zeros. */
export const AlertTiming = defineProvider('AlertTiming', () => ({
  retryDelaysMs: [1000, 5000],
}));
