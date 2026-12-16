import { describe, expect, it } from 'vite-plus/test';
import type { TimelineItem } from '@app/shared';
import { click, el, input, meta, mouseMove, mutation, snapshot, txt } from './replay-fixture.ts';
import {
  createStoryReader,
  formatOffset,
  mergeStory,
  pageOutline,
  STORY_MAX_LINES,
} from './replay-text.ts';

const T = 5_000; // visitor clock
const SERVER = 1_700_000_000_000; // server clock of the first event

/** A failed checkout: load, type an email, click Buy, an alert appears, then closes. */
const checkoutEvents = () => [
  meta(T),
  snapshot(T + 10),
  mouseMove(T + 500),
  input(T + 1000, 13),
  input(T + 1100, 13),
  input(T + 1200, 13),
  click(T + 2000, 16),
  mutation(T + 2500, {
    adds: [
      {
        parentId: 24,
        nextId: null,
        node: el(30, 'div', { role: 'alert' }, [txt(31, 'Payment failed for ann@example.com')]),
      },
    ],
  }),
  mutation(T + 6000, { removes: [{ parentId: 24, id: 30 }] }),
];

const timelineItem = (ts: number, kind: TimelineItem['kind'], label: string): TimelineItem => ({
  id: `t-${ts}`,
  kind,
  ts,
  label,
  issueId: null,
});

describe('session story', () => {
  it('tells what the user saw and did, on the server clock', () => {
    const r = createStoryReader();
    r.read({ firstTs: SERVER, events: checkoutEvents() });
    expect(r.lines.map((l) => [l.ts - SERVER, l.kind, l.text])).toEqual([
      [0, 'page', 'Page loaded: https://shop.test/checkout?token (1280x800)'],
      [1000, 'input', "Typed in field 'Email'"], // three keystrokes, one line
      [2000, 'click', "Clicked button 'Buy now'"],
      [2500, 'alert', "Alert: 'Payment failed for ann@example.com'"],
      [6000, 'alert_gone', "Alert closed: 'Payment failed for ann@example.com'"],
    ]);
  });

  it('merges the timeline in order, scrubs every line and never leaks a value', () => {
    const r = createStoryReader();
    r.read({ firstTs: SERVER, events: checkoutEvents() });
    const story = mergeStory(
      r.lines,
      [
        timelineItem(SERVER + 2100, 'request', 'POST /api/pay 500'),
        timelineItem(SERVER + 2200, 'error', 'PaymentError: card sk_live_abcdefgh123 refused'),
      ],
      SERVER,
    );
    expect(story.lines.map((l) => `${l.offset} ${l.kind}`)).toEqual([
      '0:00 page',
      '0:01 input',
      '0:02 click',
      '0:02 request',
      '0:02 error',
      '0:02 alert',
      '0:06 alert_gone',
    ]);
    const all = JSON.stringify(story);
    expect(all).toContain('[email]');
    expect(all).toContain('[secret]');
    expect(all).not.toContain('ann@example.com');
    expect(all).not.toContain('hunter2');
    expect(all).not.toContain('abc123'); // query values dropped from the URL
    expect(all).not.toContain('secretToken');
    expect(story.cut).toBe(false);
  });

  it('only reports text that appeared where a person can see it', () => {
    const r = createStoryReader();
    r.read({
      firstTs: SERVER,
      events: [
        snapshot(T),
        mutation(T + 100, {
          adds: [{ parentId: 3, nextId: null, node: el(50, 'style', {}, [txt(51, 'body{}')]) }],
        }),
        mutation(T + 200, {
          adds: [{ parentId: 22, nextId: null, node: txt(52, 'still hidden') }],
        }),
        mutation(T + 300, { adds: [{ parentId: 8, nextId: null, node: txt(53, '…') }] }),
        mutation(T + 400, {
          adds: [
            {
              parentId: 8,
              nextId: null,
              node: el(54, 'ul', {}, [el(55, 'li', {}, [txt(56, 'Order #12')])]),
            },
            { parentId: 8, nextId: null, node: el(57, 'p', {}, [txt(58, 'Shipping soon')]) },
          ],
        }),
      ],
    });
    expect(r.lines.map((l) => l.text)).toEqual(["Text appeared: 'Order #12 · Shipping soon'"]);
  });

  it('caps a long story and says so', () => {
    const events: object[] = [snapshot(T)];
    for (let i = 1; i <= STORY_MAX_LINES + 50; i++)
      events.push(click(T + i * 3000, i % 2 ? 16 : 21));
    const r = createStoryReader();
    r.read({ firstTs: SERVER, events });
    const story = mergeStory(r.lines, [], SERVER);
    expect(story.lines).toHaveLength(STORY_MAX_LINES);
    expect(story.cut).toBe(true);
  });

  it('formats offsets', () => {
    expect(formatOffset(0)).toBe('0:00');
    expect(formatOffset(65_400)).toBe('1:05');
    expect(formatOffset(3_725_000)).toBe('1:02:05');
    expect(formatOffset(-5)).toBe('0:00');
  });
});

describe('page outline', () => {
  it('lists what a person could read at that moment, without values or secrets', () => {
    const r = createStoryReader();
    r.read({ firstTs: SERVER, events: checkoutEvents() }, SERVER + 3000); // alert still open
    const page = pageOutline(r.mirror, { href: r.href, viewport: r.viewport });
    expect(page).toMatchObject({
      url: 'https://shop.test/checkout?token',
      viewport: { width: 1280, height: 800 },
      title: 'Shop',
      headings: ['Checkout'],
      alerts: ['Payment failed for [email]'],
      buttons: ["button 'Buy now'"],
      links: ["link 'Help'"],
      fields: ["field 'Email'"],
      cut: false,
    });
    expect(page.text).toContain('Write to [email]');
    const all = JSON.stringify(page);
    expect(all).not.toContain('hunter2');
    expect(all).not.toContain('secretToken');
    expect(all).not.toContain('hidden words');
  });

  it('stops at the asked moment', () => {
    const r = createStoryReader();
    r.read({ firstTs: SERVER, events: checkoutEvents() }, SERVER + 2400); // before the alert
    expect(pageOutline(r.mirror, { href: r.href, viewport: r.viewport }).alerts).toEqual([]);
  });
});
