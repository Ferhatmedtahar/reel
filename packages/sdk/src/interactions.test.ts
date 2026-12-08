// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { SUMMARY_MAX_PROPS_BYTES } from '@app/shared/grid';
import { cellOf, Interactions, selectorFor, type ClickInfo } from './interactions.ts';

let clicks: ClickInfo[];
let rage: (ClickInfo & { count: number })[];
let dead: ClickInfo[];
let it_: Interactions;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `
    <main id="app">
      <button class="buy" id="buy">Secret text 12345</button>
      <p id="text">just text</p>
      <a href="/next" id="link">go</a>
      <form id="f"><input id="email" type="text"><button type="submit" id="send">Send</button></form>
    </main>`;
  clicks = [];
  rage = [];
  dead = [];
  it_ = new Interactions({
    click: (c) => clicks.push(c),
    rageClick: (c) => rage.push(c),
    deadClick: (c) => dead.push(c),
  });
  it_.start();
});

afterEach(() => {
  it_.stop();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

const el = (id: string) => document.getElementById(id)!;
const click = (id: string, x = 10, y = 10) =>
  el(id).dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
const move = (x: number, y: number) =>
  document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x, clientY: y }));

describe('selectorFor', () => {
  it('describes structure, never text', () => {
    const s = selectorFor(el('buy'));
    expect(s).toBe('button#buy');
    expect(s).not.toContain('Secret');
  });
  it('uses classes and position when there is no stable id', () => {
    document.body.innerHTML =
      '<ul class="items"><li><i>1</i></li><li class="row"><b id="x7392841">2</b></li></ul>';
    const s = selectorFor(document.querySelector('b')!);
    expect(s).toContain('li.row');
    expect(s).toContain('ul.items');
    expect(s).not.toContain('7392841'); // generated ids are skipped
  });
});

describe('clicks', () => {
  it('reports a click with selector and position, and counts it', () => {
    click('buy', 40, 50);
    expect(clicks).toEqual([{ selector: 'button#buy', x: 40, y: 50 }]);
    expect(it_.summary().clicks).toBe(1);
  });
  it('time to first click is measured from the page start', () => {
    vi.advanceTimersByTime(2500);
    click('buy');
    click('buy');
    expect(it_.summary().time_to_first_click_ms).toBe(2500);
  });
  it('stops sending click events after 200 on one page but keeps counting', () => {
    for (let i = 0; i < 250; i++) {
      vi.advanceTimersByTime(2000); // spread out so none is a rage click
      click('buy', i * 100, 0);
    }
    expect(clicks).toHaveLength(200);
    expect(it_.summary().clicks).toBe(250);
  });
});

describe('rage clicks', () => {
  it('three clicks within a second and 30 px is one rage click', () => {
    click('buy', 100, 100);
    vi.advanceTimersByTime(200);
    click('buy', 105, 98);
    vi.advanceTimersByTime(200);
    click('buy', 98, 104);
    expect(rage).toHaveLength(1);
    expect(it_.summary().rage_clicks).toBe(1);
  });
  it('a long burst is still one rage click', () => {
    for (let i = 0; i < 8; i++) {
      click('buy', 100, 100);
      vi.advanceTimersByTime(100);
    }
    expect(rage).toHaveLength(1);
  });
  it('slow clicks, or clicks far apart, are not rage', () => {
    for (let i = 0; i < 4; i++) {
      click('buy', 100, 100);
      vi.advanceTimersByTime(600);
    }
    expect(rage).toHaveLength(0);
    for (let i = 0; i < 4; i++) {
      click('buy', i * 80, 0);
      vi.advanceTimersByTime(100);
    }
    expect(rage).toHaveLength(0);
  });
  it('a second burst after a pause is counted again', () => {
    for (let i = 0; i < 3; i++) {
      click('buy');
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(3000);
    for (let i = 0; i < 3; i++) {
      click('buy');
      vi.advanceTimersByTime(100);
    }
    expect(rage).toHaveLength(2);
  });
});

describe('dead clicks', () => {
  it('a button that does nothing is dead after one second', async () => {
    click('buy');
    await vi.advanceTimersByTimeAsync(900);
    expect(dead).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(200);
    expect(dead).toHaveLength(1);
    expect(it_.summary().dead_clicks).toBe(1);
  });
  it('a click that changes the page is not dead', async () => {
    click('buy');
    el('text').textContent = 'changed';
    await vi.advanceTimersByTimeAsync(1100);
    expect(dead).toHaveLength(0);
  });
  it('a click that starts a request is not dead', async () => {
    click('buy');
    it_.noteNetwork();
    await vi.advanceTimersByTimeAsync(1100);
    expect(dead).toHaveLength(0);
  });
  it('plain text and form fields cannot be dead', async () => {
    click('text');
    click('email');
    await vi.advanceTimersByTimeAsync(1100);
    expect(dead).toHaveLength(0);
  });
});

describe('scroll, mouse and idle', () => {
  it('tracks the deepest scroll as a percentage', () => {
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      value: 4000,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'innerHeight', { value: 800, configurable: true });
    Object.defineProperty(globalThis, 'scrollY', { value: 0, configurable: true });
    globalThis.dispatchEvent(new Event('scroll'));
    expect(it_.summary().scroll_max_pct).toBe(20);
    Object.defineProperty(globalThis, 'scrollY', { value: 1600, configurable: true });
    globalThis.dispatchEvent(new Event('scroll'));
    Object.defineProperty(globalThis, 'scrollY', { value: 400, configurable: true });
    globalThis.dispatchEvent(new Event('scroll'));
    expect(it_.summary().scroll_max_pct).toBe(60); // does not go back down
  });

  it('adds up distance and counts reversals', () => {
    move(0, 0);
    vi.advanceTimersByTime(60);
    move(100, 0);
    vi.advanceTimersByTime(60);
    move(200, 0);
    vi.advanceTimersByTime(60);
    move(100, 0); // turns back
    vi.advanceTimersByTime(60);
    move(200, 0); // turns back again
    const s = it_.summary();
    expect(s.move_distance_px).toBe(400);
    expect(s.move_direction_changes).toBe(2);
  });
  it('a straight line has no direction changes, and tiny jitter is ignored', () => {
    for (let i = 0; i < 5; i++) {
      move(i * 50, 0);
      vi.advanceTimersByTime(60);
    }
    move(200, 1);
    vi.advanceTimersByTime(60);
    expect(it_.summary().move_direction_changes).toBe(0);
  });

  it('idle time counts gaps of 5 seconds or more, not short pauses', () => {
    vi.advanceTimersByTime(2000);
    document.dispatchEvent(new KeyboardEvent('keydown'));
    vi.advanceTimersByTime(8000);
    document.dispatchEvent(new KeyboardEvent('keydown'));
    expect(it_.summary().idle_ms).toBe(8000);
  });
  it('a click after a minute of nothing is flagged', () => {
    vi.advanceTimersByTime(61_000);
    click('buy');
    expect(it_.summary().long_idle_click).toBe(true);
  });
});

describe('hover and forms', () => {
  const over = (id: string) => el(id).dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  it('keeps the five buttons hovered longest, ignoring brief passes', () => {
    over('buy');
    vi.advanceTimersByTime(1200);
    over('link');
    vi.advanceTimersByTime(100); // too short
    over('send');
    vi.advanceTimersByTime(500);
    over('text');
    const dwell = it_.summary().hover_dwell;
    expect(dwell.map((d) => d.selector)).toEqual(['button#buy', 'button#send']);
    expect(dwell[0]!.ms).toBe(1200);
  });
  it('focus in a form without submitting is an abandon; submitting is not', () => {
    el('email').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(it_.summary().form_abandon).toBe(true);
    el('f').dispatchEvent(new Event('submit', { bubbles: true }));
    expect(it_.summary().form_abandon).toBe(false);
  });
  it('a new page starts from zero', () => {
    click('buy');
    el('email').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    it_.newPage();
    expect(it_.summary()).toMatchObject({
      clicks: 0,
      rage_clicks: 0,
      form_abandon: false,
      time_to_first_click_ms: null,
    });
  });
});

describe('heatmap cells', () => {
  it('maps a document position to a 2 percent column and a 50 px row', () => {
    expect(cellOf(0, 0, 1000)).toEqual([0, 0]);
    expect(cellOf(19, 49, 1000)).toEqual([0, 0]);
    expect(cellOf(20, 50, 1000)).toEqual([1, 1]);
    expect(cellOf(999, 120, 1000)).toEqual([49, 2]);
    expect(cellOf(5000, 0, 1000)).toEqual([49, 0]); // wider than the document: last column
    expect(cellOf(10, 100_000, 1000)).toBeNull(); // below the last row
    expect(cellOf(10, 10, 0)).toBeNull();
  });

  it('counts clicks and moves per cell in the page summary, busiest first', () => {
    Object.defineProperty(globalThis, 'scrollY', { value: 0, configurable: true });
    Object.defineProperty(globalThis, 'innerWidth', { value: 1000, configurable: true });
    click('buy', 100, 100);
    vi.advanceTimersByTime(2000);
    click('buy', 105, 110);
    vi.advanceTimersByTime(2000);
    click('buy', 500, 10);
    move(0, 0);
    vi.advanceTimersByTime(60);
    move(30, 0);
    const s = it_.summary();
    expect(s.click_cells).toEqual([
      [5, 2, 2],
      [25, 0, 1],
    ]);
    expect(s.move_cells).toEqual(
      expect.arrayContaining([
        [0, 0, 1],
        [1, 0, 1],
      ]),
    );
  });

  it('a busy page still fits in one summary', () => {
    Object.defineProperty(globalThis, 'innerWidth', { value: 1000, configurable: true });
    for (let i = 0; i < 3000; i++) {
      vi.advanceTimersByTime(60);
      move((i * 37) % 1000, (i * 53) % 90_000);
    }
    const s = it_.summary();
    expect(s.move_cells.length).toBeLessThanOrEqual(150);
    expect(JSON.stringify({ ...s, time_on_page_ms: 1 }).length).toBeLessThan(
      SUMMARY_MAX_PROPS_BYTES,
    );
  });
});
