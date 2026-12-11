// Request bodies shaped like the real browser SDK sends them. Pure functions, no I/O, so a test can check
// that the server accepts every shape the load generator sends (apps/server/src/testing/stress-payloads.test.ts).

export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

const ROUTES = [
  '/',
  '/pricing',
  '/products',
  '/products/42',
  '/cart',
  '/checkout',
  '/account',
  '/blog/hello',
];

/** Deterministic small PRNG so runs are comparable. */
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** One `/v1/e` batch: pageviews, clicks, requests (some failing), custom events. */
export function eventBatch({ visitor, session, n, rand, now = Date.now() }) {
  const count = 5 + Math.floor(rand() * 20);
  const route = ROUTES[Math.floor(rand() * ROUTES.length)];
  const events = [];
  for (let k = 0; k < count; k++) {
    const kind =
      k === 0 && n % 3 === 0
        ? 'pageview'
        : rand() < 0.65
          ? 'click'
          : rand() < 0.85
            ? 'request'
            : 'custom';
    const ts = now - (count - k) * 120;
    const url = `https://shop.test${route}`;
    const id = `e-${session}-${n}-${k}`;
    if (kind === 'request') {
      events.push({
        id,
        type: 'request',
        ts,
        url,
        props: {
          method: rand() < 0.8 ? 'GET' : 'POST',
          target: `https://shop.test/api/items/${k}`,
          status: rand() < 0.03 ? 500 : 200,
          duration_ms: Math.round(20 + rand() * 400),
        },
      });
    } else if (kind === 'click') {
      events.push({
        id,
        type: 'click',
        ts,
        url,
        props: {
          selector: `button#b${k % 12}`,
          x: Math.round(rand() * 1280),
          y: Math.round(rand() * 800),
          text: 'Add',
        },
      });
    } else {
      events.push({
        id,
        type: kind,
        ts,
        url,
        props: kind === 'custom' ? { name: 'add_to_cart' } : {},
      });
    }
  }
  return {
    batch_id: `b-${session}-${n}`,
    sent_at: now,
    sdk: { name: 'reel-stress', version: '1' },
    session_id: session,
    anon_id: anonId(visitor),
    user_id: visitor % 4 === 0 ? `user-${visitor}` : null,
    events,
  };
}

/** A DOM tree for an rrweb full snapshot, roughly the size of a small e-commerce page. */
function domTree(rand, nodes) {
  let id = 1;
  const text = (t) => ({ type: 3, textContent: t, id: id++ });
  const el = (tagName, attributes, childNodes = []) => ({
    type: 2,
    tagName,
    attributes,
    childNodes,
    id: id++,
  });
  const cards = [];
  for (let i = 0; i < nodes; i++) {
    cards.push(
      el('div', { class: `card card-${i % 7}`, 'data-id': String(i) }, [
        el('img', { src: `/img/p${i}.webp`, alt: `Product ${i}`, width: '320', height: '240' }),
        el('h3', { class: 'title' }, [
          text(`Product name number ${i} ${rand().toString(36).slice(2, 10)}`),
        ]),
        el('p', { class: 'price' }, [text(`$${(rand() * 200).toFixed(2)}`)]),
        el('button', { class: 'btn btn-primary', type: 'button' }, [text('Add to cart')]),
      ]),
    );
  }
  return {
    type: 0,
    childNodes: [
      { type: 1, name: 'html', publicId: '', systemId: '', id: id++ },
      el('html', { lang: 'en' }, [
        el('head', {}, [
          el('title', {}, [text('Shop')]),
          el('style', { _cssText: '.card{display:grid}'.repeat(40) }),
        ]),
        el('body', { class: 'page' }, [el('main', { id: 'app' }, cards)]),
      ]),
    ],
    id: id++,
  };
}

/** The first replay chunk of a session: meta + full snapshot. About 150 kB of JSON before gzip. */
export function replayFirstChunk({ visitor, session, rand, now = Date.now() }) {
  return {
    batch_id: `r-${session}-0`,
    session_id: session,
    anon_id: anonId(visitor),
    user_id: null,
    sent_at: now,
    seq: 0,
    events: [
      {
        type: 4,
        timestamp: now - 1000,
        data: { href: 'https://shop.test/', width: 1280, height: 800 },
      },
      {
        type: 2,
        timestamp: now - 990,
        data: { node: domTree(rand, 220), initialOffset: { top: 0, left: 0 } },
      },
    ],
  };
}

/** A later replay chunk: mouse moves, scrolls, a few mutations. A few kB of JSON. */
export function replayChunk({ visitor, session, seq, rand, now = Date.now() }) {
  const events = [];
  const count = 20 + Math.floor(rand() * 60);
  for (let k = 0; k < count; k++) {
    const ts = now - (count - k) * 60;
    const r = rand();
    if (r < 0.6) {
      events.push({
        type: 3,
        timestamp: ts,
        data: {
          source: 1,
          positions: [
            { x: Math.round(rand() * 1280), y: Math.round(rand() * 800), id: 5, timeOffset: -20 },
          ],
        },
      });
    } else if (r < 0.8) {
      events.push({
        type: 3,
        timestamp: ts,
        data: { source: 3, id: 1, x: 0, y: Math.round(rand() * 3000) },
      });
    } else {
      events.push({
        type: 3,
        timestamp: ts,
        data: {
          source: 0,
          texts: [{ id: 40 + k, value: `$${(rand() * 200).toFixed(2)}` }],
          attributes: [],
          removes: [],
          adds: [],
        },
      });
    }
  }
  return {
    batch_id: `r-${session}-${seq}`,
    session_id: session,
    anon_id: anonId(visitor),
    user_id: null,
    sent_at: now,
    seq,
    events,
  };
}

/** One fake public IP per visitor, so per-IP limits behave as with real traffic behind a proxy. */
export const visitorIp = (v) => `10.${(v >> 16) & 255}.${(v >> 8) & 255}.${v & 255}`;

/** Ids the way the SDK makes them: at least 8 characters. */
export const anonId = (v) => `anon-${String(v).padStart(6, '0')}`;
export const sessionId = (v, s) => `sess-${String(v).padStart(6, '0')}-${s}`;
