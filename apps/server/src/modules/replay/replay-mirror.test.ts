import { describe, expect, it } from 'vite-plus/test';
import { applyMutation, createMirror, MAX_NODES } from './replay-mirror.ts';
import { checkoutPage, el, txt } from './replay-fixture.ts';

const loaded = () => {
  const m = createMirror();
  m.load(checkoutPage());
  return m;
};

describe('replay mirror', () => {
  it('reads the visible text of a snapshot, and nothing that is never shown', () => {
    const m = loaded();
    const text = m.textOf(8);
    expect(text).toContain('Checkout');
    expect(text).toContain('Buy now');
    expect(text).toContain('[blocked]');
    expect(text).toContain('Help');
    expect(text).not.toContain('secretToken');
    expect(text).not.toContain('hidden words');
    expect(text).not.toContain('hunter2'); // a field's value is never text
  });

  it('names what was clicked or typed in, from the element a person meant', () => {
    const m = loaded();
    expect(m.describe(16)).toBe("button 'Buy now'"); // the text node inside the button's span
    expect(m.describe(13)).toBe("field 'Email'"); // label linked with for=
    expect(m.describe(21)).toBe("link 'Help'");
    expect(m.describe(10)).toBe("h1 'Checkout'"); // not a control: its tag and text
  });

  it('applies adds, removes, text and attribute changes, and reports alerts', () => {
    const m = loaded();
    const added = applyMutation(m, {
      adds: [
        // Child listed before its parent: resolved on a second pass.
        { parentId: 30, nextId: null, node: txt(31, 'Payment failed') },
        { parentId: 24, nextId: null, node: el(30, 'div', { role: 'alert' }) },
      ],
      removes: [{ parentId: 8, id: 20 }],
      texts: [{ id: 10, value: 'Pay' }],
      attributes: [{ id: 14, attributes: { disabled: '', type: null } }],
    });
    expect(added.added).toEqual([30]); // only the top of the added subtree
    expect(m.alertRoot(31)?.id).toBe(30);
    expect(m.textOf(8)).toContain('Payment failed');
    expect(m.textOf(8)).not.toContain('Help');
    expect(m.textOf(9)).toBe('Pay');
    expect(m.get(14)?.attrs.has('disabled')).toBe(true);
    expect(m.get(14)?.attrs.has('type')).toBe(false);

    const gone = applyMutation(m, { removes: [{ parentId: 24, id: 30 }] });
    expect(gone.alertsGone).toEqual(['Payment failed']);
  });

  it('inserts an added node before its next sibling', () => {
    const m = loaded();
    applyMutation(m, {
      adds: [{ parentId: 8, nextId: 9, node: el(40, 'nav', {}, [txt(41, 'Menu')]) }],
    });
    expect(m.textOf(8).startsWith('Menu Checkout')).toBe(true);
  });

  it('survives hostile input: junk events, deep nesting, prototype keys, too many nodes', () => {
    const m = createMirror();
    expect(() => m.load(null)).not.toThrow();
    expect(() => m.load({ id: 'x', type: 0 })).not.toThrow();
    expect(() => applyMutation(m, { adds: 'nope', removes: [null, 3], texts: [{}] })).not.toThrow();

    // 100,000 levels deep: a recursive reader would overflow the stack.
    let deep: object = txt(200_001, 'bottom');
    for (let i = 200_000; i > 100_000; i--) deep = el(i, 'div', {}, [deep]);
    m.load({ type: 0, id: 1, childNodes: [deep] });
    expect(m.textOf(1)).toBe('bottom');

    m.load({
      type: 0,
      id: 1,
      childNodes: [el(2, 'p', JSON.parse('{"__proto__":{"x":"1"},"a":"b"}'))],
    });
    expect(({} as Record<string, unknown>).x).toBeUndefined();

    const many = Array.from({ length: MAX_NODES + 10 }, (_, i) => txt(i + 10, 'x'));
    m.load({ type: 0, id: 1, childNodes: [el(2, 'body', {}, many)] });
    expect(m.nodes.size).toBe(MAX_NODES);
    expect(m.truncated).toBe(true);
  });
});
