/** Hand-written rrweb data for the replay text tests. Shapes follow `@rrweb/types` 2.4.0. */

type Attrs = Record<string, string | number | true>;

export const el = (
  id: number,
  tagName: string,
  attributes: Attrs = {},
  childNodes: object[] = [],
) => ({
  type: 2,
  id,
  tagName,
  attributes,
  childNodes,
});
export const txt = (id: number, textContent: string) => ({ type: 3, id, textContent });

/**
 * A checkout page. Holds things that must never come out as text: a script, a hidden div, the real value of
 * an unmasked field (`hunter2`), and an email to be scrubbed.
 */
export const checkoutPage = () => ({
  type: 0,
  id: 1,
  childNodes: [
    el(2, 'html', {}, [
      el(3, 'head', {}, [
        el(4, 'title', {}, [txt(5, 'Shop')]),
        el(6, 'script', {}, [txt(7, 'var secretToken = 1')]),
      ]),
      el(8, 'body', {}, [
        el(9, 'h1', {}, [txt(10, 'Checkout')]),
        el(11, 'label', { for: 'email' }, [txt(12, 'Email')]),
        el(13, 'input', { id: 'email', type: 'email', value: 'hunter2' }),
        el(14, 'button', { type: 'submit' }, [el(15, 'span', {}, [txt(16, 'Buy now')])]),
        el(17, 'div', { class: 'rr-block', rr_width: '100px', rr_height: '20px' }),
        el(18, 'p', {}, [txt(19, 'Questions? Write to ann@example.com')]),
        el(20, 'a', { href: '/help' }, [txt(21, 'Help')]),
        el(22, 'div', { hidden: true }, [txt(23, 'hidden words')]),
        el(24, 'div', { id: 'toasts' }),
      ]),
    ]),
  ],
});

export const meta = (timestamp: number, href = 'https://shop.test/checkout?token=abc123#pay') => ({
  type: 4,
  timestamp,
  data: { href, width: 1280, height: 800 },
});
export const snapshot = (timestamp: number, node: object = checkoutPage()) => ({
  type: 2,
  timestamp,
  data: { node, initialOffset: { top: 0, left: 0 } },
});
export const click = (timestamp: number, id: number) => ({
  type: 3,
  timestamp,
  data: { source: 2, type: 2, id, x: 10, y: 10 },
});
export const input = (timestamp: number, id: number, text = 'hunter2', isChecked = false) => ({
  type: 3,
  timestamp,
  data: { source: 5, id, text, isChecked, userTriggered: true },
});
export const mutation = (
  timestamp: number,
  m: { adds?: object[]; removes?: object[]; texts?: object[]; attributes?: object[] },
) => ({
  type: 3,
  timestamp,
  data: { source: 0, adds: [], removes: [], texts: [], attributes: [], ...m },
});
export const mouseMove = (timestamp: number) => ({
  type: 3,
  timestamp,
  data: { source: 1, positions: [{ x: 1, y: 2, id: 8, timeOffset: 0 }] },
});
