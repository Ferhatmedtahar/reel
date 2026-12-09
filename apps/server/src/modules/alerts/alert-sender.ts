import type { AlertChannel, AlertChannels, AlertType } from '@app/shared';
import { defineProvider } from '../../core/index.ts';
import { SettingsService } from '../settings/settings.service.ts';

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
    // A redirect could carry the request to a host the admin never entered (an internal service).
    redirect: 'manual',
  });
  if (res.status >= 300 && res.status < 400)
    throw new Error(`HTTP ${res.status} (redirects are not followed)`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

/** Real senders. Tests replace this provider with a fake. */
export const AlertSenderProvider = defineProvider<AlertSender>('AlertSender', (inject) => {
  const settings = inject(SettingsService);
  return {
    configured: () => ({
      webhook: !!settings.string('alertWebhookUrl'),
      telegram: !!settings.string('telegramBotToken') && !!settings.string('telegramChatId'),
    }),
    async send(channel, payload) {
      const webhook = settings.string('alertWebhookUrl');
      const token = settings.string('telegramBotToken');
      const chatId = settings.string('telegramChatId');
      if (channel === 'webhook' && webhook) {
        await post(webhook, payload);
      } else if (channel === 'telegram' && token && chatId) {
        // The token is part of the URL, so errors must never echo it: only the status is kept.
        await post(`https://api.telegram.org/bot${token}/sendMessage`, {
          chat_id: chatId,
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
