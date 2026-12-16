/**
 * A text-only mirror of a recorded page. It reads rrweb events (full snapshot plus mutations) and keeps a map of
 * node id to tag, attributes, text and children, enough to name an element ("button 'Buy now'") and to read the
 * visible text of the page. No DOM library: Reel stays one small container.
 *
 * Recordings are posted with a public key, so every event is untrusted input. Nothing here recurses (a deeply
 * nested snapshot cannot overflow the stack), attributes are copied into a Map (no prototype tricks), and the
 * node count is capped.
 */

/** rrweb event and source numbers we read (`@rrweb/types` 2.4.0). */
export const RR = {
  FullSnapshot: 2,
  IncrementalSnapshot: 3,
  Meta: 4,
  Mutation: 0,
  MouseInteraction: 2,
  Input: 5,
  Click: 2,
} as const;

const NODE_DOCUMENT = 0;
const NODE_ELEMENT = 2;
const NODE_TEXT = 3;

/** Past this many nodes the mirror stops growing; the text it gives may then be incomplete. */
export const MAX_NODES = 200_000;

export interface RrEvent {
  type: number;
  timestamp: number;
  data?: unknown;
}

export interface MNode {
  id: number;
  /** 0 document, 2 element, 3 text; other node types are not kept. */
  type: number;
  /** Lower-case tag name for elements, '' otherwise. */
  tag: string;
  attrs: Map<string, string>;
  text: string;
  parent: number | null;
  children: number[];
}

/** Tags whose content is never shown as text. */
const SKIP = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'head',
  'svg',
  'iframe',
  'object',
]);
const FIELD_TAGS = new Set(['input', 'textarea', 'select']);
const ACTION_ROLES = new Set([
  'button',
  'link',
  'menuitem',
  'tab',
  'checkbox',
  'radio',
  'switch',
  'option',
]);
const ALERT_ROLES = new Set(['alert', 'alertdialog', 'dialog']);
const BUTTON_INPUTS = new Set(['submit', 'button', 'reset', 'image']);

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

export const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();
export const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export function createMirror() {
  const nodes = new Map<number, MNode>();
  let rootId: number | null = null;
  let full = false;

  /** Adds a serialized node and its subtree (iteratively). Returns the top node's id, or null. */
  function insertTree(raw: unknown, parent: number | null, before: number | null): number | null {
    if (!isObj(raw) || !isId(raw.id)) return null;
    const topId = raw.id;
    const stack: { raw: Raw; parent: number | null; before: number | null }[] = [
      { raw, parent, before },
    ];
    while (stack.length) {
      const item = stack.pop()!;
      const r = item.raw;
      if (!isId(r.id) || typeof r.type !== 'number') continue;
      if (r.type !== NODE_DOCUMENT && r.type !== NODE_ELEMENT && r.type !== NODE_TEXT) continue;
      if (nodes.size >= MAX_NODES) {
        full = true;
        break;
      }
      if (nodes.has(r.id)) remove(r.id); // a re-added node replaces the old one
      const attrs = new Map<string, string>();
      if (isObj(r.attributes)) {
        for (const [k, v] of Object.entries(r.attributes)) {
          if (typeof v === 'string') attrs.set(k, v);
          else if (typeof v === 'number' || v === true) attrs.set(k, String(v));
        }
      }
      const node: MNode = {
        id: r.id,
        type: r.type,
        tag: typeof r.tagName === 'string' ? r.tagName.toLowerCase() : '',
        attrs,
        text:
          r.type === NODE_TEXT && typeof r.textContent === 'string' && !r.isStyle
            ? r.textContent
            : '',
        parent: item.parent,
        children: [],
      };
      nodes.set(node.id, node);
      const p = item.parent === null ? undefined : nodes.get(item.parent);
      if (p) {
        const at = item.before === null ? -1 : p.children.indexOf(item.before);
        if (at < 0) p.children.push(node.id);
        else p.children.splice(at, 0, node.id);
      }
      if (Array.isArray(r.childNodes)) {
        // Pushed in reverse so they pop in document order and each appends after the previous one.
        for (let i = r.childNodes.length - 1; i >= 0; i--) {
          const child = r.childNodes[i];
          if (isObj(child)) stack.push({ raw: child, parent: node.id, before: null });
        }
      }
    }
    return nodes.has(topId) ? topId : null;
  }

  function remove(id: number) {
    const node = nodes.get(id);
    if (!node) return;
    const p = node.parent === null ? undefined : nodes.get(node.parent);
    if (p) p.children = p.children.filter((c) => c !== id);
    const stack = [id];
    while (stack.length) {
      const n = nodes.get(stack.pop()!);
      if (!n) continue;
      nodes.delete(n.id);
      stack.push(...n.children);
    }
  }

  const ancestors = function* (id: number, max = 50) {
    let n = nodes.get(id);
    for (let i = 0; n && i < max; i++) {
      yield n;
      n = n.parent === null ? undefined : nodes.get(n.parent);
    }
  };

  /** True when the node is inside something that is never shown (script, style, hidden...). */
  function isHidden(id: number): boolean {
    for (const n of ancestors(id)) {
      if (SKIP.has(n.tag) || n.attrs.has('hidden') || n.attrs.get('aria-hidden') === 'true')
        return true;
    }
    return false;
  }

  /** An element rrweb blocked (`rr-block`, `[data-pt-block]`): kept as an empty box with its size. */
  const isBlocked = (n: MNode) => n.attrs.has('rr_width') || n.attrs.has('rr_height');

  /** Visible text under a node, in document order, whitespace collapsed, stopping once `max` is reached. */
  function textOf(id: number, max = 2000): string {
    const out: string[] = [];
    let len = 0;
    const stack = [id];
    while (stack.length && len < max) {
      const n = nodes.get(stack.pop()!);
      if (!n) continue;
      if (n.type === NODE_TEXT) {
        const t = collapse(n.text);
        if (t) {
          out.push(t);
          len += t.length + 1;
        }
        continue;
      }
      if (SKIP.has(n.tag) || n.attrs.has('hidden') || n.attrs.get('aria-hidden') === 'true')
        continue;
      if (isBlocked(n)) {
        out.push('[blocked]');
        len += 10;
        continue;
      }
      if (n.tag === 'input') {
        const type = (n.attrs.get('type') ?? 'text').toLowerCase();
        const v = n.attrs.get('value');
        if (BUTTON_INPUTS.has(type) && v) out.push(collapse(v)); // a button's label, not typed data
        continue;
      }
      if (n.tag === 'img' && n.attrs.get('alt')) out.push(collapse(n.attrs.get('alt')!));
      for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]!);
    }
    return clip(out.join(' '), max);
  }

  /** The element a click was really meant for: the nearest button, link, field or ARIA control. */
  function actionable(id: number): MNode | undefined {
    let first: MNode | undefined;
    let depth = 0;
    for (const n of ancestors(id, 8)) {
      if (n.type !== NODE_ELEMENT) continue;
      first ??= n;
      const role = n.attrs.get('role') ?? '';
      if (['button', 'a', 'summary', 'label', 'option'].includes(n.tag) || FIELD_TAGS.has(n.tag))
        return n;
      if (ACTION_ROLES.has(role)) return n;
      if (++depth > 6) break;
    }
    return first;
  }

  /** The label of a form field: `aria-label`, a wrapping or linked `<label>`, then placeholder or name. */
  function fieldLabel(n: MNode): string {
    const direct = n.attrs.get('aria-label');
    if (direct) return collapse(direct);
    for (const a of ancestors(n.id, 6)) if (a.tag === 'label') return textOf(a.id, 80);
    const id = n.attrs.get('id');
    if (id) {
      for (const other of nodes.values()) {
        if (other.tag === 'label' && other.attrs.get('for') === id) return textOf(other.id, 80);
      }
    }
    return collapse(
      n.attrs.get('placeholder') ?? n.attrs.get('name') ?? n.attrs.get('title') ?? '',
    );
  }

  /** "button 'Buy now'", "link 'Pricing'", "field 'Email'", or "div" when nothing names it. */
  function describe(id: number): string {
    const n = actionable(id);
    if (!n) return 'an element';
    const role = n.attrs.get('role') ?? '';
    const type = (n.attrs.get('type') ?? '').toLowerCase();
    let kind: string = n.tag || 'element';
    if (n.tag === 'a' || role === 'link') kind = 'link';
    else if (
      n.tag === 'button' ||
      role === 'button' ||
      (n.tag === 'input' && BUTTON_INPUTS.has(type))
    )
      kind = 'button';
    else if (FIELD_TAGS.has(n.tag)) kind = type === 'checkbox' || type === 'radio' ? type : 'field';
    else if (role) kind = role;
    const name =
      kind === 'field' || kind === 'checkbox' || kind === 'radio'
        ? fieldLabel(n)
        : collapse(n.attrs.get('aria-label') ?? '') ||
          textOf(n.id, 80) ||
          collapse(n.attrs.get('title') ?? n.attrs.get('alt') ?? '');
    return name ? `${kind} '${clip(name, 80)}'` : kind;
  }

  /** True when the node or an ancestor is an alert, dialog or live region. */
  function alertRoot(id: number): MNode | undefined {
    for (const n of ancestors(id, 20)) {
      const role = n.attrs.get('role') ?? '';
      const live = n.attrs.get('aria-live');
      if (n.tag === 'dialog' || ALERT_ROLES.has(role) || (live && live !== 'off')) return n;
    }
    return undefined;
  }

  return {
    nodes,
    get root() {
      return rootId;
    },
    /** True once the node cap was hit: text may be incomplete. */
    get truncated() {
      return full;
    },
    get: (id: number) => nodes.get(id),
    /** Replaces everything with a full snapshot's tree. */
    load(snapshotNode: unknown) {
      nodes.clear();
      rootId = insertTree(snapshotNode, null, null);
    },
    /** Adds a node under `parentId`, before `nextId` when known. Returns false when the parent is missing. */
    add(parentId: number, nextId: number | null, node: unknown): number | null | false {
      if (!nodes.has(parentId)) return false;
      return insertTree(node, parentId, nextId);
    },
    remove,
    setText(id: number, value: string | null) {
      const n = nodes.get(id);
      if (n && n.type === NODE_TEXT) n.text = value ?? '';
    },
    setAttrs(id: number, attrs: unknown) {
      const n = nodes.get(id);
      if (!n || !isObj(attrs)) return;
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null) n.attrs.delete(k);
        else if (typeof v === 'string') n.attrs.set(k, v);
      }
    },
    isHidden,
    textOf,
    describe,
    alertRoot,
    fieldLabel,
    isBlocked,
  };
}

export type Mirror = ReturnType<typeof createMirror>;

/**
 * Applies one rrweb mutation to the mirror and reports what text appeared and which alerts went away. rrweb's own
 * player removes first, then adds (retrying adds whose parent arrives later in the same batch), then text and
 * attribute changes; this follows the same order.
 */
export function applyMutation(
  m: Mirror,
  data: Raw,
): { added: number[]; alertsGone: string[]; alertTexts: number[] } {
  const alertsGone: string[] = [];
  if (Array.isArray(data.removes)) {
    for (const r of data.removes) {
      if (!isObj(r) || !isId(r.id)) continue;
      // An alert box, or text inside one, is going away.
      if (m.nodes.has(r.id) && m.alertRoot(r.id) && !m.isHidden(r.id)) {
        const text = m.textOf(r.id, 200);
        if (text) alertsGone.push(text);
      }
      m.remove(r.id);
    }
  }

  const added: number[] = [];
  if (Array.isArray(data.adds)) {
    let pending = data.adds.filter(isObj);
    for (let pass = 0; pass < 5 && pending.length; pass++) {
      const next: Raw[] = [];
      for (const a of pending) {
        if (!isId(a.parentId)) continue;
        const id = m.add(a.parentId, isId(a.nextId) ? a.nextId : null, a.node);
        if (id === false) next.push(a);
        else if (id !== null) added.push(id);
      }
      if (next.length === pending.length) break;
      pending = next;
    }
  }

  const alertTexts: number[] = [];
  if (Array.isArray(data.texts)) {
    for (const t of data.texts) {
      if (!isObj(t) || !isId(t.id)) continue;
      m.setText(t.id, typeof t.value === 'string' ? t.value : null);
      if (m.alertRoot(t.id)) alertTexts.push(t.id);
    }
  }
  if (Array.isArray(data.attributes)) {
    for (const a of data.attributes) if (isObj(a) && isId(a.id)) m.setAttrs(a.id, a.attributes);
  }
  // Only the top of each added subtree: its text already covers what was added under it.
  const set = new Set(added);
  const tops = added.filter((id) => {
    const n = m.get(id);
    return n && !(n.parent !== null && set.has(n.parent));
  });
  return { added: tops, alertsGone, alertTexts };
}
