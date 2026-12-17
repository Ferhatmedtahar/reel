var AppWebReplay = (function (e) {
  Object.defineProperty(e, Symbol.toStringTag, { value: `Module` });
  function t(e) {
    '@babel/helpers - typeof';
    return (
      (t =
        typeof Symbol == `function` && typeof Symbol.iterator == `symbol`
          ? function (e) {
              return typeof e;
            }
          : function (e) {
              return e &&
                typeof Symbol == `function` &&
                e.constructor === Symbol &&
                e !== Symbol.prototype
                ? `symbol`
                : typeof e;
            }),
      t(e)
    );
  }
  function n(e, n) {
    if (t(e) != `object` || !e) return e;
    var r;
    if (typeof Symbol < `u` && (r = e[Symbol.toPrimitive]) !== void 0) {
      var i = r.call(e, n || `default`);
      if (t(i) != `object`) return i;
      throw TypeError(`@@toPrimitive must return a primitive value.`);
    }
    return (n === `string` ? String : Number)(e);
  }
  function r(e) {
    var r = n(e, `string`);
    return t(r) == `symbol` ? r : r + ``;
  }
  function i(e, t, n) {
    return (
      (t = r(t)) in e
        ? Object.defineProperty(e, t, { value: n, enumerable: !0, configurable: !0, writable: !0 })
        : (e[t] = n),
      e
    );
  }
  var a = /* @__PURE__ */ (function (e) {
      return (
        (e[(e.DomContentLoaded = 0)] = `DomContentLoaded`),
        (e[(e.Load = 1)] = `Load`),
        (e[(e.FullSnapshot = 2)] = `FullSnapshot`),
        (e[(e.IncrementalSnapshot = 3)] = `IncrementalSnapshot`),
        (e[(e.Meta = 4)] = `Meta`),
        (e[(e.Custom = 5)] = `Custom`),
        (e[(e.Plugin = 6)] = `Plugin`),
        (e[(e.Asset = 7)] = `Asset`),
        (e[(e.Annotation = 8)] = `Annotation`),
        e
      );
    })({}),
    o = /* @__PURE__ */ (function (e) {
      return (
        (e[(e.Mutation = 0)] = `Mutation`),
        (e[(e.MouseMove = 1)] = `MouseMove`),
        (e[(e.MouseInteraction = 2)] = `MouseInteraction`),
        (e[(e.Scroll = 3)] = `Scroll`),
        (e[(e.ViewportResize = 4)] = `ViewportResize`),
        (e[(e.Input = 5)] = `Input`),
        (e[(e.TouchMove = 6)] = `TouchMove`),
        (e[(e.MediaInteraction = 7)] = `MediaInteraction`),
        (e[(e.StyleSheetRule = 8)] = `StyleSheetRule`),
        (e[(e.CanvasMutation = 9)] = `CanvasMutation`),
        (e[(e.Font = 10)] = `Font`),
        (e[(e.Log = 11)] = `Log`),
        (e[(e.Drag = 12)] = `Drag`),
        (e[(e.StyleDeclaration = 13)] = `StyleDeclaration`),
        (e[(e.Selection = 14)] = `Selection`),
        (e[(e.AdoptedStyleSheet = 15)] = `AdoptedStyleSheet`),
        (e[(e.CustomElement = 16)] = `CustomElement`),
        e
      );
    })({}),
    s = /* @__PURE__ */ (function (e) {
      return (
        (e[(e.MouseUp = 0)] = `MouseUp`),
        (e[(e.MouseDown = 1)] = `MouseDown`),
        (e[(e.Click = 2)] = `Click`),
        (e[(e.ContextMenu = 3)] = `ContextMenu`),
        (e[(e.DblClick = 4)] = `DblClick`),
        (e[(e.Focus = 5)] = `Focus`),
        (e[(e.Blur = 6)] = `Blur`),
        (e[(e.TouchStart = 7)] = `TouchStart`),
        (e[(e.TouchMove_Departed = 8)] = `TouchMove_Departed`),
        (e[(e.TouchEnd = 9)] = `TouchEnd`),
        (e[(e.TouchCancel = 10)] = `TouchCancel`),
        e
      );
    })({}),
    c = /* @__PURE__ */ (function (e) {
      return (
        (e[(e.Mouse = 0)] = `Mouse`), (e[(e.Pen = 1)] = `Pen`), (e[(e.Touch = 2)] = `Touch`), e
      );
    })({}),
    l = /* @__PURE__ */ (function (e) {
      return (
        (e[(e[`2D`] = 0)] = `2D`), (e[(e.WebGL = 1)] = `WebGL`), (e[(e.WebGL2 = 2)] = `WebGL2`), e
      );
    })({}),
    u = /* @__PURE__ */ (function (e) {
      return (
        (e[(e.Play = 0)] = `Play`),
        (e[(e.Pause = 1)] = `Pause`),
        (e[(e.Seeked = 2)] = `Seeked`),
        (e[(e.VolumeChange = 3)] = `VolumeChange`),
        (e[(e.RateChange = 4)] = `RateChange`),
        e
      );
    })({}),
    d = /* @__PURE__ */ (function (e) {
      return (
        (e[(e.Document = 0)] = `Document`),
        (e[(e.DocumentType = 1)] = `DocumentType`),
        (e[(e.Element = 2)] = `Element`),
        (e[(e.Text = 3)] = `Text`),
        (e[(e.CDATA = 4)] = `CDATA`),
        (e[(e.Comment = 5)] = `Comment`),
        e
      );
    })({}),
    f = {
      Node: [
        `childNodes`,
        `parentNode`,
        `parentElement`,
        `textContent`,
        `ownerDocument`,
        `firstChild`,
        `lastChild`,
        `nextSibling`,
        `previousSibling`,
      ],
      ShadowRoot: [`host`, `styleSheets`],
      Element: [`shadowRoot`, `querySelector`, `querySelectorAll`],
      MutationObserver: [],
    },
    p = {
      Node: [`contains`, `getRootNode`],
      ShadowRoot: [`getSelection`],
      Element: [],
      MutationObserver: [`constructor`],
    },
    m = {},
    h = {},
    g = 0;
  function _(e) {
    let t = globalThis?.Zone?.__symbol__?.(e);
    if (t && globalThis[t]) return globalThis[t];
  }
  function v(e) {
    if (m[e]) return m[e];
    let t = (_(e) || globalThis[e]).prototype,
      n = e in f ? f[e] : void 0,
      r = !!(
        n &&
        n.every(
          (e) => !!Object.getOwnPropertyDescriptor(t, e)?.get?.toString().includes(`[native code]`),
        )
      ),
      i = e in p ? p[e] : void 0,
      a = !!(
        i && i.every((e) => typeof t[e] == `function` && t[e]?.toString().includes(`[native code]`))
      );
    if (r && a) return ((m[e] = t), t);
    let o;
    try {
      ((o = document.createElement(`iframe`)),
        (o.style.display = `none`),
        document.body.appendChild(o));
      let t = o.contentWindow[e].prototype;
      if (!t) throw Error(`no prototype on untainted constructor`);
      let n = navigator.userAgent;
      return (
        n.includes(`Safari`) && !n.includes(`Chrome`)
          ? (o.classList.add(`rr-block`),
            o.setAttribute(`__rrwebUntaintedMutationObserver`, ``),
            (h[e] = () => o?.remove()))
          : o.remove(),
        (m[e] = t),
        t
      );
    } catch {
      return (o?.remove(), t);
    }
  }
  var y = {};
  function b(e, t, n) {
    let r = y[e]?.[n];
    if (r) return r.call(t);
    let i = v(e),
      a = Object.getOwnPropertyDescriptor(i, n)?.get;
    return a ? (((y[e] || (y[e] = {}))[n] = a), a.call(t)) : t[n];
  }
  var x = {};
  function S(e, t, n) {
    let r = `${e}.${String(n)}`;
    if (x[r]) return x[r].bind(t);
    let i = v(e)[n];
    return typeof i == `function` ? ((x[r] = i), i.bind(t)) : t[n];
  }
  function C(e) {
    return b(`Node`, e, `ownerDocument`);
  }
  function w(e) {
    return b(`Node`, e, `childNodes`);
  }
  function ee(e) {
    return b(`Node`, e, `parentNode`);
  }
  function T(e) {
    return b(`Node`, e, `parentElement`);
  }
  function E(e) {
    return b(`Node`, e, `textContent`);
  }
  function D(e) {
    return b(`Node`, e, `firstChild`);
  }
  function O(e) {
    return b(`Node`, e, `lastChild`);
  }
  function k(e) {
    return b(`Node`, e, `nextSibling`);
  }
  function A(e) {
    return b(`Node`, e, `previousSibling`);
  }
  function te(e, t) {
    return S(`Node`, e, `contains`)(t);
  }
  function ne(e) {
    return S(`Node`, e, `getRootNode`)();
  }
  function re(e) {
    return !e || !(`host` in e) ? null : b(`ShadowRoot`, e, `host`);
  }
  function ie(e) {
    return e.styleSheets;
  }
  function ae(e) {
    return !e || !(`shadowRoot` in e) ? null : b(`Element`, e, `shadowRoot`);
  }
  function oe(e, t) {
    return b(`Element`, e, `querySelector`)(t);
  }
  function se(e, t) {
    return b(`Element`, e, `querySelectorAll`)(t);
  }
  function ce() {
    let e = v(`MutationObserver`);
    g++;
    let t = !1;
    return [
      e.constructor,
      () => {
        if (t || ((t = !0), --g !== 0)) return;
        let e = h.MutationObserver;
        if (e)
          try {
            e();
          } finally {
            (delete m.MutationObserver, delete h.MutationObserver);
          }
      },
    ];
  }
  var le = Date.now;
  /*@__PURE__*/ /[1-9][0-9]{12}/.test(Date.now().toString()) ||
    (le = () => /* @__PURE__ */ new Date().getTime());
  function j(e, t, n) {
    try {
      if (!(t in e)) return () => {};
      let r = e[t],
        i = n(r);
      return (
        typeof i == `function` &&
          ((i.prototype = i.prototype || {}),
          Object.defineProperties(i, { __rrweb_original__: { enumerable: !1, value: r } })),
        (e[t] = i),
        () => {
          e[t] = r;
        }
      );
    } catch {
      return () => {};
    }
  }
  var M = {
    ownerDocument: C,
    childNodes: w,
    parentNode: ee,
    parentElement: T,
    textContent: E,
    firstChild: D,
    lastChild: O,
    nextSibling: k,
    previousSibling: A,
    contains: te,
    getRootNode: ne,
    host: re,
    styleSheets: ie,
    shadowRoot: ae,
    querySelector: oe,
    querySelectorAll: se,
    nowTimestamp: le,
    mutationObserverCtor: ce,
    patch: j,
  };
  function N(e) {
    return e.nodeType === e.ELEMENT_NODE;
  }
  function P(e) {
    let t = (e && `host` in e && `mode` in e && M.host(e)) || null;
    return !!(t && `shadowRoot` in t && M.shadowRoot(t) === e);
  }
  function F(e) {
    return Object.prototype.toString.call(e) === `[object ShadowRoot]`;
  }
  function I(e) {
    return (
      e.includes(` background-clip: text;`) &&
        !e.includes(` -webkit-background-clip: text;`) &&
        (e = e.replace(
          /\sbackground-clip:\s*text;/g,
          ` -webkit-background-clip: text; background-clip: text;`,
        )),
      e
    );
  }
  function L(e) {
    let { cssText: t } = e;
    if (t.split(`"`).length < 3) return t;
    let n = [`@import`, `url(${JSON.stringify(e.href)})`];
    return (
      e.layerName === `` ? n.push(`layer`) : e.layerName && n.push(`layer(${e.layerName})`),
      e.supportsText && n.push(`supports(${e.supportsText})`),
      e.media.length && n.push(e.media.mediaText),
      n.join(` `) + `;`
    );
  }
  function R(e) {
    try {
      let t = e.rules || e.cssRules;
      if (!t) return null;
      let n = e.href;
      return (
        !n && e.ownerNode && (n = e.ownerNode.baseURI), I(Array.from(t, (e) => z(e, n)).join(``))
      );
    } catch {
      return null;
    }
  }
  function z(e, t) {
    if (de(e)) {
      let t;
      try {
        t = R(e.styleSheet) || L(e);
      } catch {
        t = e.cssText;
      }
      return e.styleSheet.href ? Ee(t, e.styleSheet.href) : t;
    }
    {
      let n = e.cssText;
      return (fe(e) && e.selectorText.includes(`:`) && (n = ue(n)), t ? Ee(n, t) : n);
    }
  }
  function ue(e) {
    return e.replace(/(\[(?:[\w-]+)[^\\])(:(?:[\w-]+)\])/gm, `$1\\$2`);
  }
  function de(e) {
    return `styleSheet` in e;
  }
  function fe(e) {
    return `selectorText` in e;
  }
  var pe = class {
    constructor() {
      (i(this, `idNodeMap`, /* @__PURE__ */ new Map()),
        i(this, `nodeMetaMap`, /* @__PURE__ */ new WeakMap()));
    }
    getId(e) {
      return e ? (this.getMeta(e)?.id ?? -1) : -1;
    }
    getNode(e) {
      return this.idNodeMap.get(e) || null;
    }
    getIds() {
      return Array.from(this.idNodeMap.keys());
    }
    getMeta(e) {
      return this.nodeMetaMap.get(e) || null;
    }
    removeNodeFromMap(e) {
      let t = this.getId(e);
      (this.idNodeMap.delete(t),
        e.childNodes && e.childNodes.forEach((e) => this.removeNodeFromMap(e)));
      let n = M.shadowRoot(e);
      n && this.removeNodeFromMap(n);
    }
    has(e) {
      return this.idNodeMap.has(e);
    }
    hasNode(e) {
      return this.nodeMetaMap.has(e);
    }
    add(e, t) {
      let n = t.id;
      (this.idNodeMap.set(n, e), this.nodeMetaMap.set(e, t));
    }
    replace(e, t) {
      let n = this.getNode(e);
      if (n) {
        let e = this.nodeMetaMap.get(n);
        e && this.nodeMetaMap.set(t, e);
      }
      this.idNodeMap.set(e, t);
    }
    reset() {
      ((this.idNodeMap = /* @__PURE__ */ new Map()),
        (this.nodeMetaMap = /* @__PURE__ */ new WeakMap()));
    }
  };
  function me() {
    return new pe();
  }
  function he({ element: e, maskInputOptions: t, tagName: n, type: r, value: i, maskInputFn: a }) {
    let o = i || ``,
      s = r && B(r);
    return ((t[n.toLowerCase()] || (s && t[s])) && (o = a ? a(o, e) : `*`.repeat(o.length)), o);
  }
  function B(e) {
    return e.toLowerCase();
  }
  var ge = `__rrweb_original__`;
  function _e(e) {
    let t = e.getContext(`2d`);
    if (!t) return !0;
    for (let n = 0; n < e.width; n += 50)
      for (let r = 0; r < e.height; r += 50) {
        let i = t.getImageData,
          a = ge in i ? i[ge] : i;
        if (
          new Uint32Array(
            a.call(t, n, r, Math.min(50, e.width - n), Math.min(50, e.height - r)).data.buffer,
          ).some((e) => e !== 0)
        )
          return !1;
      }
    return !0;
  }
  function ve(e) {
    let t = e.type;
    return e.hasAttribute(`data-rr-is-password`) ? `password` : t ? B(t) : null;
  }
  function ye(e, t) {
    let n;
    try {
      n = new URL(e, t ?? window.location.href);
    } catch {
      return null;
    }
    return n.pathname.match(/\.([0-9a-z]+)(?:$)/i)?.[1] ?? null;
  }
  function be(e) {
    let t = ``;
    return (
      (t = e.indexOf(`//`) > -1 ? e.split(`/`).slice(0, 3).join(`/`) : e.split(`/`)[0]),
      (t = t.split(`?`)[0]),
      t
    );
  }
  var xe = /url\((?:(')([^']*)'|(")(.*?)"|([^)]*))\)/gm,
    Se = /^(?:[a-z+]+:)?\/\//i,
    Ce = /^www\..*/i,
    we = /^(data:)([^,]*),(.*)/i,
    Te = /^blob:/i;
  function Ee(e, t) {
    return (e || ``).replace(xe, (e, n, r, i, a, o) => {
      let s = r || a || o,
        c = n || i || ``;
      if (!s) return e;
      if (Se.test(s) || Ce.test(s) || we.test(s) || Te.test(s) || s[0] === `#`)
        return `url(${c}${s}${c})`;
      if (s[0] === `/`) return `url(${c}${be(t) + s}${c})`;
      let l = s.split(`#`)[0],
        u = s.substring(l.length),
        d = t.split(`#`)[0].split(`/`),
        f = l.split(`/`);
      d.pop();
      for (let e of f)
        if (e === `.`) continue;
        else e === `..` ? d.pop() : d.push(e);
      return `url(${c}${d.join(`/`)}${u}${c})`;
    });
  }
  var De = `(?:/\\*[^*]*\\*/)|[\\s;]`,
    Oe = RegExp(`${De}|\\b(0)px?`, `g`),
    ke = new RegExp(De, `g`);
  function Ae(e, t = !1) {
    return t ? e.replace(ke, ``) : e.replace(Oe, `$1`);
  }
  function je(e, t, n = !1) {
    let r = Array.from(t.childNodes),
      i = [],
      a = 0;
    if (r.length > 1 && e && typeof e == `string`) {
      let t = Ae(e, n),
        o = t.length / e.length;
      for (let s = 1; s < r.length; s++)
        if (r[s].textContent && typeof r[s].textContent == `string`) {
          let c = Ae(r[s].textContent, n),
            l = 3;
          for (
            ;
            l < c.length && (c[l].match(/[a-zA-Z0-9]/) || c.indexOf(c.substring(0, l), 1) !== -1);
            l++
          );
          for (; l < c.length; l++) {
            let u = c.substring(0, l),
              d = t.split(u),
              f = -1;
            if (d.length === 2) f = d[0].length;
            else if (d.length > 2 && d[0] === `` && r[s - 1].textContent !== ``)
              f = t.indexOf(u, 1);
            else if (d.length === 1) {
              if (((u = u.substring(0, u.length - 1)), (d = t.split(u)), d.length <= 1))
                return (i.push(e), i);
              l = 101;
            } else l === c.length - 1 && (f = t.indexOf(u));
            if (d.length >= 2 && l > 100) {
              let e = r[s - 1].textContent;
              if (e && typeof e == `string`) {
                let n = Ae(e).length;
                f = t.indexOf(u, n);
              }
              f === -1 && (f = d[0].length);
            }
            if (f !== -1) {
              let s = Math.floor(f / o);
              for (; s > 0 && s < e.length;) {
                if (((a += 1), a > 50 * r.length)) return (i.push(e), i);
                let c = Ae(e.substring(0, s), n);
                if (c.length === f) {
                  (i.push(e.substring(0, s)), (e = e.substring(s)), (t = t.substring(f)));
                  break;
                }
                c.length < f
                  ? (s += Math.max(1, Math.floor((f - c.length) / o)))
                  : (s -= Math.max(1, Math.floor((c.length - f) * o)));
              }
              break;
            }
          }
        }
    }
    return (i.push(e), i);
  }
  function Me(e, t) {
    return je(e, t).join(`/* rr_split */`);
  }
  var Ne = 1,
    Pe = /* @__PURE__ */ RegExp(`[^a-z0-9-_:]`);
  function Fe() {
    return Ne++;
  }
  function Ie(e) {
    if (e instanceof HTMLFormElement) return `form`;
    let t = B(e.tagName);
    return Pe.test(t) ? `div` : t;
  }
  var V,
    Le,
    Re = /^[^ \t\n\r\u000c]+/,
    ze = /^[, \t\n\r\u000c]+/;
  function Be(e, t) {
    if (t.trim() === ``) return t;
    let n = 0;
    function r(e) {
      let r,
        i = e.exec(t.substring(n));
      return i ? ((r = i[0]), (n += r.length), r) : ``;
    }
    let i = [];
    for (; r(ze), !(n >= t.length);) {
      let a = r(Re);
      if (a.slice(-1) === `,`) ((a = He(e, a.substring(0, a.length - 1))), i.push(a));
      else {
        let r = ``;
        a = He(e, a);
        let o = !1;
        for (;;) {
          let e = t.charAt(n);
          if (e === ``) {
            i.push((a + r).trim());
            break;
          }
          if (o) e === `)` && (o = !1);
          else {
            if (e === `,`) {
              ((n += 1), i.push((a + r).trim()));
              break;
            }
            e === `(` && (o = !0);
          }
          ((r += e), (n += 1));
        }
      }
    }
    return i.join(`, `);
  }
  var Ve = /* @__PURE__ */ new WeakMap();
  function He(e, t) {
    return !t || t.trim() === `` ? t : We(e, t);
  }
  function Ue(e) {
    return !!(e.tagName === `svg` || e.ownerSVGElement);
  }
  function We(e, t) {
    let n = Ve.get(e);
    if ((n || ((n = e.createElement(`a`)), Ve.set(e, n)), !t)) t = ``;
    else if (t.startsWith(`blob:`) || t.startsWith(`data:`)) return t;
    return (n.setAttribute(`href`, t), n.href);
  }
  function Ge(e, t, n, r) {
    return (
      r &&
      (n === `src` ||
      (n === `href` && (t !== `use` || r[0] !== `#`)) ||
      (n === `xlink:href` && r[0] !== `#`) ||
      (n === `background` && [`table`, `td`, `th`].includes(t))
        ? He(e, r)
        : n === `srcset`
          ? Be(e, r)
          : n === `style`
            ? Ee(r, We(e))
            : t === `object` && n === `data`
              ? He(e, r)
              : r)
    );
  }
  function Ke(e, t, n) {
    return [`video`, `audio`].includes(e) && B(t) === `autoplay`;
  }
  function qe(e, t, n) {
    try {
      if (typeof t == `string`) {
        if (e.classList.contains(t)) return !0;
      } else
        for (let n = e.classList.length; n--;) {
          let r = e.classList[n];
          if (t.test(r)) return !0;
        }
      if (n) return e.matches(n);
    } catch {}
    return !1;
  }
  function Je(e, t, n) {
    if (!e) return !1;
    if (e.nodeType !== e.ELEMENT_NODE) return n ? Je(M.parentNode(e), t, n) : !1;
    for (let n = e.classList.length; n--;) {
      let r = e.classList[n];
      if (t.test(r)) return !0;
    }
    return n ? Je(M.parentNode(e), t, n) : !1;
  }
  function Ye(e, t, n, r) {
    let i;
    if (N(e)) {
      if (((i = e), !M.childNodes(i).length)) return !1;
    } else if (M.parentElement(e) === null) return !1;
    else i = M.parentElement(e);
    try {
      if (typeof t == `string`) {
        if (r) {
          if (i.closest(`.${t}`)) return !0;
        } else if (i.classList.contains(t)) return !0;
      } else if (Je(i, t, r)) return !0;
      if (n) {
        if (r) {
          if (i.closest(n)) return !0;
        } else if (i.matches(n)) return !0;
      }
    } catch {}
    return !1;
  }
  function Xe(e, t, n) {
    let r = e.contentWindow;
    if (!r) return;
    let i = !1,
      a;
    try {
      a = r.document.readyState;
    } catch {
      return;
    }
    if (a !== `complete`) {
      let r = setTimeout(() => {
        i || (t(), (i = !0));
      }, n);
      e.addEventListener(`load`, () => {
        (clearTimeout(r), (i = !0), t());
      });
      return;
    }
    let o = `about:blank`;
    if (r.location.href !== o || e.src === o || e.src === ``)
      return (setTimeout(t, 0), e.addEventListener(`load`, t));
    e.addEventListener(`load`, t);
  }
  function Ze(e, t, n) {
    let r = !1,
      i;
    try {
      i = e.sheet;
    } catch {
      return;
    }
    if (i) return;
    let a = setTimeout(() => {
      r || (t(), (r = !0));
    }, n);
    e.addEventListener(`load`, () => {
      (clearTimeout(a), (r = !0), t());
    });
  }
  function Qe(e, t) {
    let {
        doc: n,
        mirror: r,
        blockClass: i,
        blockSelector: a,
        needsMask: o,
        inlineStylesheet: s,
        maskInputOptions: c = {},
        maskTextFn: l,
        maskInputFn: u,
        dataURLOptions: f = {},
        inlineImages: p,
        recordCanvas: m,
        keepIframeSrcFn: h,
        newlyAddedElement: g = !1,
        cssCaptured: _ = !1,
      } = t,
      v = $e(n, r);
    switch (e.nodeType) {
      case e.DOCUMENT_NODE:
        return e.compatMode === `CSS1Compat`
          ? { type: d.Document, childNodes: [] }
          : { type: d.Document, childNodes: [], compatMode: e.compatMode };
      case e.DOCUMENT_TYPE_NODE:
        return {
          type: d.DocumentType,
          name: e.name,
          publicId: e.publicId,
          systemId: e.systemId,
          rootId: v,
        };
      case e.ELEMENT_NODE:
        return tt(e, {
          doc: n,
          blockClass: i,
          blockSelector: a,
          inlineStylesheet: s,
          maskInputOptions: c,
          maskInputFn: u,
          dataURLOptions: f,
          inlineImages: p,
          recordCanvas: m,
          keepIframeSrcFn: h,
          newlyAddedElement: g,
          rootId: v,
        });
      case e.TEXT_NODE:
        return et(e, { doc: n, needsMask: o, maskTextFn: l, rootId: v, cssCaptured: _ });
      case e.CDATA_SECTION_NODE:
        return { type: d.CDATA, textContent: ``, rootId: v };
      case e.COMMENT_NODE:
        return { type: d.Comment, textContent: M.textContent(e) || ``, rootId: v };
      default:
        return !1;
    }
  }
  function $e(e, t) {
    if (!t.hasNode(e)) return;
    let n = t.getId(e);
    return n === 1 ? void 0 : n;
  }
  function et(e, t) {
    let { needsMask: n, maskTextFn: r, rootId: i, cssCaptured: a } = t,
      o = M.parentNode(e),
      s = o && o.tagName,
      c = ``,
      l = s === `STYLE` || void 0,
      u = s === `SCRIPT` || void 0;
    return (
      u
        ? (c = `SCRIPT_PLACEHOLDER`)
        : a || ((c = M.textContent(e)), l && c && (c = Ee(c, We(t.doc)))),
      !l && !u && c && n && (c = r ? r(c, M.parentElement(e)) : c.replace(/[\S]/g, `*`)),
      { type: d.Text, textContent: c || ``, rootId: i }
    );
  }
  function tt(e, t) {
    let {
        doc: n,
        blockClass: r,
        blockSelector: i,
        inlineStylesheet: a,
        maskInputOptions: o = {},
        maskInputFn: s,
        dataURLOptions: c = {},
        inlineImages: l,
        recordCanvas: u,
        keepIframeSrcFn: f,
        newlyAddedElement: p = !1,
        rootId: m,
      } = t,
      h = qe(e, r, i),
      g = Ie(e),
      _ = {},
      v = e.attributes.length;
    for (let t = 0; t < v; t++) {
      let r = e.attributes[t];
      Ke(g, r.name, r.value) || (_[r.name] = Ge(n, g, B(r.name), r.value));
    }
    if (g === `link` && a) {
      let t = Array.from(n.styleSheets).find((t) => t.href === e.href),
        r = null;
      (t && (r = R(t)), r && (delete _.rel, delete _.href, (_._cssText = r)));
    }
    if (g === `style` && e.sheet) {
      let t = R(e.sheet);
      t && (e.childNodes.length > 1 && (t = Me(t, e)), (_._cssText = t));
    }
    if ([`input`, `textarea`, `select`].includes(g)) {
      let t = e.value,
        n = e.checked;
      _.type !== `radio` && _.type !== `checkbox` && _.type !== `submit` && _.type !== `button` && t
        ? (_.value = he({
            element: e,
            type: ve(e),
            tagName: g,
            value: t,
            maskInputOptions: o,
            maskInputFn: s,
          }))
        : n && (_.checked = n);
    }
    if (
      (g === `option` && (e.selected && !o.select ? (_.selected = !0) : delete _.selected),
      g === `dialog` &&
        e.open &&
        (_.rr_open_mode = e.matches(`dialog:modal`) ? `modal` : `non-modal`),
      g === `canvas` && u)
    ) {
      if (e.__context === `2d`) _e(e) || (_.rr_dataURL = e.toDataURL(c.type, c.quality));
      else if (!(`__context` in e)) {
        let t = e.toDataURL(c.type, c.quality),
          r = n.createElement(`canvas`);
        ((r.width = e.width),
          (r.height = e.height),
          t !== r.toDataURL(c.type, c.quality) && (_.rr_dataURL = t));
      }
    }
    if (g === `img` && l && !h) {
      V || ((V = n.createElement(`canvas`)), (Le = V.getContext(`2d`)));
      let t = e,
        r = t.currentSrc || t.getAttribute(`src`) || `<unknown-src>`,
        i = t.crossOrigin,
        a = () => {
          t.removeEventListener(`load`, a);
          try {
            ((V.width = t.naturalWidth),
              (V.height = t.naturalHeight),
              Le.drawImage(t, 0, 0),
              (_.rr_dataURL = V.toDataURL(c.type, c.quality)));
          } catch (e) {
            if (t.crossOrigin !== `anonymous`) {
              ((t.crossOrigin = `anonymous`),
                t.complete && t.naturalWidth !== 0 ? a() : t.addEventListener(`load`, a));
              return;
            }
            console.warn(`Cannot inline img src=${r}! Error: ${e}`);
          }
          t.crossOrigin === `anonymous` &&
            (i ? (_.crossOrigin = i) : t.removeAttribute(`crossorigin`));
        };
      t.complete && t.naturalWidth !== 0 ? a() : t.addEventListener(`load`, a);
    }
    if ([`audio`, `video`].includes(g)) {
      let t = _;
      ((t.rr_mediaState = e.paused ? `paused` : `played`),
        (t.rr_mediaCurrentTime = e.currentTime),
        (t.rr_mediaPlaybackRate = e.playbackRate),
        (t.rr_mediaMuted = e.muted),
        (t.rr_mediaLoop = e.loop),
        (t.rr_mediaVolume = e.volume));
    }
    if (
      (p ||
        (e.scrollLeft && (_.rr_scrollLeft = e.scrollLeft),
        e.scrollTop && (_.rr_scrollTop = e.scrollTop)),
      h)
    ) {
      let { width: t, height: n } = e.getBoundingClientRect();
      _ = { class: _.class, rr_width: `${t}px`, rr_height: `${n}px` };
    }
    g === `iframe` && !f(_.src) && (e.contentDocument || (_.rr_src = _.src), delete _.src);
    let y;
    try {
      customElements.get(g) && (y = !0);
    } catch {}
    return {
      type: d.Element,
      tagName: g,
      attributes: _,
      childNodes: [],
      isSVG: Ue(e) || void 0,
      needBlock: h,
      rootId: m,
      isCustom: y,
    };
  }
  function H(e) {
    return e == null ? `` : e.toLowerCase();
  }
  function nt(e) {
    return e === !0 || e === `all`
      ? {
          script: !0,
          comment: !0,
          headFavicon: !0,
          headWhitespace: !0,
          headMetaSocial: !0,
          headMetaRobots: !0,
          headMetaHttpEquiv: !0,
          headMetaVerification: !0,
          headMetaAuthorship: e === `all`,
          headMetaDescKeywords: e === `all`,
          headTitleMutations: e === `all`,
        }
      : e || {};
  }
  function rt(e, t) {
    return !!(
      (t.comment && e.type === d.Comment) ||
      (e.type === d.Element &&
        ((t.script &&
          (e.tagName === `script` ||
            (e.tagName === `link` &&
              ((e.attributes.rel === `preload` && e.attributes.as === `script`) ||
                e.attributes.rel === `modulepreload`)) ||
            (e.tagName === `link` &&
              e.attributes.rel === `prefetch` &&
              typeof e.attributes.href == `string` &&
              ye(e.attributes.href) === `js`))) ||
          (t.headFavicon &&
            ((e.tagName === `link` && e.attributes.rel === `shortcut icon`) ||
              (e.tagName === `meta` &&
                (H(e.attributes.name).match(/^msapplication-tile(image|color)$/) ||
                  H(e.attributes.name) === `application-name` ||
                  H(e.attributes.rel) === `icon` ||
                  H(e.attributes.rel) === `apple-touch-icon` ||
                  H(e.attributes.rel) === `shortcut icon`)))) ||
          (e.tagName === `meta` &&
            ((t.headMetaDescKeywords && H(e.attributes.name).match(/^description|keywords$/)) ||
              (t.headMetaSocial &&
                (H(e.attributes.property).match(/^(og|twitter|fb):/) ||
                  H(e.attributes.name).match(/^(og|twitter):/) ||
                  H(e.attributes.name) === `pinterest`)) ||
              (t.headMetaRobots &&
                (H(e.attributes.name) === `robots` ||
                  H(e.attributes.name) === `googlebot` ||
                  H(e.attributes.name) === `bingbot`)) ||
              (t.headMetaHttpEquiv && e.attributes[`http-equiv`] !== void 0) ||
              (t.headMetaAuthorship &&
                (H(e.attributes.name) === `author` ||
                  H(e.attributes.name) === `generator` ||
                  H(e.attributes.name) === `framework` ||
                  H(e.attributes.name) === `publisher` ||
                  H(e.attributes.name) === `progid` ||
                  H(e.attributes.property).match(/^article:/) ||
                  H(e.attributes.property).match(/^product:/))) ||
              (t.headMetaVerification &&
                (H(e.attributes.name) === `google-site-verification` ||
                  H(e.attributes.name) === `yandex-verification` ||
                  H(e.attributes.name) === `csrf-token` ||
                  H(e.attributes.name) === `p:domain_verify` ||
                  H(e.attributes.name) === `verify-v1` ||
                  H(e.attributes.name) === `verification` ||
                  H(e.attributes.name) === `shopify-checkout-api-token`))))))
    );
  }
  function it(e, t) {
    let {
        doc: n,
        mirror: r,
        blockClass: i,
        blockSelector: a,
        maskTextClass: o,
        maskTextSelector: s,
        skipChild: c = !1,
        inlineStylesheet: l = !0,
        maskInputOptions: u = {},
        maskTextFn: f,
        maskInputFn: p,
        slimDOMOptions: m,
        dataURLOptions: h = {},
        inlineImages: g = !1,
        recordCanvas: _ = !1,
        onSerialize: v,
        onIframeLoad: y,
        iframeLoadTimeout: b = 5e3,
        onStylesheetLoad: x,
        stylesheetLoadTimeout: S = 5e3,
        keepIframeSrcFn: C = () => !1,
        newlyAddedElement: w = !1,
        cssCaptured: ee = !1,
      } = t,
      { needsMask: T } = t,
      { preserveWhiteSpace: E = !0 } = t;
    T || (T = Ye(e, o, s, T === void 0));
    let D = Qe(e, {
      doc: n,
      mirror: r,
      blockClass: i,
      blockSelector: a,
      needsMask: T,
      inlineStylesheet: l,
      maskInputOptions: u,
      maskTextFn: f,
      maskInputFn: p,
      dataURLOptions: h,
      inlineImages: g,
      recordCanvas: _,
      keepIframeSrcFn: C,
      newlyAddedElement: w,
      cssCaptured: ee,
    });
    if (!D) return (console.warn(e, `not serialized`), null);
    let O;
    O = r.hasNode(e)
      ? r.getId(e)
      : rt(D, m) || (!E && D.type === d.Text && !D.textContent.replace(/^\s+|\s+$/gm, ``).length)
        ? -2
        : Fe();
    let k = Object.assign(D, { id: O });
    if ((r.add(e, k), O === -2)) return null;
    v && v(e);
    let A = !c;
    if (k.type === d.Element) {
      ((A = A && !k.needBlock), delete k.needBlock);
      let t = M.shadowRoot(e);
      t && F(t) && (k.isShadowHost = !0);
    }
    if ((k.type === d.Document || k.type === d.Element) && A) {
      m.headWhitespace && k.type === d.Element && k.tagName === `head` && (E = !1);
      let t = {
        doc: n,
        mirror: r,
        blockClass: i,
        blockSelector: a,
        needsMask: T,
        maskTextClass: o,
        maskTextSelector: s,
        skipChild: c,
        inlineStylesheet: l,
        maskInputOptions: u,
        maskTextFn: f,
        maskInputFn: p,
        slimDOMOptions: m,
        dataURLOptions: h,
        inlineImages: g,
        recordCanvas: _,
        preserveWhiteSpace: E,
        onSerialize: v,
        onIframeLoad: y,
        iframeLoadTimeout: b,
        onStylesheetLoad: x,
        stylesheetLoadTimeout: S,
        keepIframeSrcFn: C,
        cssCaptured: !1,
      };
      if (k.type !== d.Element || k.tagName !== `textarea` || k.attributes.value === void 0) {
        k.type === d.Element &&
          k.attributes._cssText !== void 0 &&
          typeof k.attributes._cssText == `string` &&
          (t.cssCaptured = !0);
        for (let n of Array.from(M.childNodes(e))) {
          let e = it(n, t);
          e && k.childNodes.push(e);
        }
      }
      let w = null;
      if (N(e) && (w = M.shadowRoot(e)))
        for (let e of Array.from(M.childNodes(w))) {
          let n = it(e, t);
          n && (F(w) && (n.isShadow = !0), k.childNodes.push(n));
        }
    }
    let te = M.parentNode(e);
    return (
      te && P(te) && F(te) && (k.isShadow = !0),
      k.type === d.Element &&
        k.tagName === `iframe` &&
        !qe(e, i, a) &&
        Xe(
          e,
          () => {
            let t = e.contentDocument;
            if (t && y) {
              let n = it(t, {
                doc: t,
                mirror: r,
                blockClass: i,
                blockSelector: a,
                needsMask: T,
                maskTextClass: o,
                maskTextSelector: s,
                skipChild: !1,
                inlineStylesheet: l,
                maskInputOptions: u,
                maskTextFn: f,
                maskInputFn: p,
                slimDOMOptions: m,
                dataURLOptions: h,
                inlineImages: g,
                recordCanvas: _,
                preserveWhiteSpace: E,
                onSerialize: v,
                onIframeLoad: y,
                iframeLoadTimeout: b,
                onStylesheetLoad: x,
                stylesheetLoadTimeout: S,
                keepIframeSrcFn: C,
              });
              n && y(e, n);
            }
          },
          b,
        ),
      k.type === d.Element &&
        k.tagName === `link` &&
        typeof k.attributes.rel == `string` &&
        (k.attributes.rel === `stylesheet` ||
          (k.attributes.rel === `preload` &&
            typeof k.attributes.href == `string` &&
            ye(k.attributes.href) === `css`)) &&
        Ze(
          e,
          () => {
            if (x) {
              let t = it(e, {
                doc: n,
                mirror: r,
                blockClass: i,
                blockSelector: a,
                needsMask: T,
                maskTextClass: o,
                maskTextSelector: s,
                skipChild: !1,
                inlineStylesheet: l,
                maskInputOptions: u,
                maskTextFn: f,
                maskInputFn: p,
                slimDOMOptions: m,
                dataURLOptions: h,
                inlineImages: g,
                recordCanvas: _,
                preserveWhiteSpace: E,
                onSerialize: v,
                onIframeLoad: y,
                iframeLoadTimeout: b,
                onStylesheetLoad: x,
                stylesheetLoadTimeout: S,
                keepIframeSrcFn: C,
              });
              t && x(e, t);
            }
          },
          S,
        ),
      k
    );
  }
  function at(e, t) {
    let {
      mirror: n = new pe(),
      blockClass: r = `rr-block`,
      blockSelector: i = null,
      maskTextClass: a = `rr-mask`,
      maskTextSelector: o = null,
      inlineStylesheet: s = !0,
      inlineImages: c = !1,
      recordCanvas: l = !1,
      maskAllInputs: u = !1,
      maskTextFn: d,
      maskInputFn: f,
      slimDOM: p = !1,
      dataURLOptions: m,
      preserveWhiteSpace: h,
      onSerialize: g,
      onIframeLoad: _,
      iframeLoadTimeout: v,
      onStylesheetLoad: y,
      stylesheetLoadTimeout: b,
      keepIframeSrcFn: x = () => !1,
    } = t || {};
    return it(e, {
      doc: e,
      mirror: n,
      blockClass: r,
      blockSelector: i,
      maskTextClass: a,
      maskTextSelector: o,
      skipChild: !1,
      inlineStylesheet: s,
      maskInputOptions:
        u === !0
          ? {
              color: !0,
              date: !0,
              'datetime-local': !0,
              email: !0,
              month: !0,
              number: !0,
              range: !0,
              search: !0,
              tel: !0,
              text: !0,
              time: !0,
              url: !0,
              week: !0,
              textarea: !0,
              select: !0,
              password: !0,
            }
          : u === !1
            ? { password: !0 }
            : u,
      maskTextFn: d,
      maskInputFn: f,
      slimDOMOptions: nt(p),
      dataURLOptions: m,
      inlineImages: c,
      recordCanvas: l,
      preserveWhiteSpace: h,
      onSerialize: g,
      onIframeLoad: _,
      iframeLoadTimeout: v,
      onStylesheetLoad: y,
      stylesheetLoadTimeout: b,
      keepIframeSrcFn: x,
      newlyAddedElement: !1,
    });
  }
  function U(e, t, n = document) {
    let r = { capture: !0, passive: !0 };
    return (n.addEventListener(e, t, r), () => n.removeEventListener(e, t, r));
  }
  var W = `Please stop import mirror directly. Instead of that,\r
now you can use replayer.getMirror() to access the mirror instance of a replayer,\r
or you can use record.mirror to access the mirror instance during recording.`,
    ot = {
      map: {},
      getId() {
        return (console.error(W), -1);
      },
      getNode() {
        return (console.error(W), null);
      },
      removeNodeFromMap() {
        console.error(W);
      },
      has() {
        return (console.error(W), !1);
      },
      reset() {
        console.error(W);
      },
    };
  typeof window < `u` &&
    window.Proxy &&
    window.Reflect &&
    (ot = new Proxy(ot, {
      get(e, t, n) {
        return (t === `map` && console.error(W), Reflect.get(e, t, n));
      },
    }));
  function st(e, t, n = {}) {
    let r = null,
      i = 0;
    return function (...a) {
      let o = Date.now();
      !i && n.leading === !1 && (i = o);
      let s = t - (o - i),
        c = this;
      s <= 0 || s > t
        ? (r && (clearTimeout(r), (r = null)), (i = o), e.apply(c, a))
        : !r &&
          n.trailing !== !1 &&
          (r = setTimeout(() => {
            ((i = n.leading === !1 ? 0 : Date.now()), (r = null), e.apply(c, a));
          }, s));
    };
  }
  function ct(e, t, n, r, i = window) {
    let a = i.Object.getOwnPropertyDescriptor(e, t);
    return (
      i.Object.defineProperty(
        e,
        t,
        r
          ? n
          : {
              set(e) {
                (setTimeout(() => {
                  n.set.call(this, e);
                }, 0),
                  a && a.set && a.set.call(this, e));
              },
            },
      ),
      () => ct(e, t, a || {}, !0)
    );
  }
  function lt(e) {
    let t = e.document;
    return {
      left: t.scrollingElement
        ? t.scrollingElement.scrollLeft
        : e.pageXOffset === void 0
          ? t.documentElement.scrollLeft ||
            (t?.body && M.parentElement(t.body)?.scrollLeft) ||
            t?.body?.scrollLeft ||
            0
          : e.pageXOffset,
      top: t.scrollingElement
        ? t.scrollingElement.scrollTop
        : e.pageYOffset === void 0
          ? t?.documentElement.scrollTop ||
            (t?.body && M.parentElement(t.body)?.scrollTop) ||
            t?.body?.scrollTop ||
            0
          : e.pageYOffset,
    };
  }
  function ut() {
    return (
      window.innerHeight ||
      (document.documentElement && document.documentElement.clientHeight) ||
      (document.body && document.body.clientHeight)
    );
  }
  function dt() {
    return (
      window.innerWidth ||
      (document.documentElement && document.documentElement.clientWidth) ||
      (document.body && document.body.clientWidth)
    );
  }
  function ft(e) {
    return e ? (e.nodeType === e.ELEMENT_NODE ? e : M.parentElement(e)) : null;
  }
  function G(e, t, n, r) {
    if (!e) return !1;
    let i = ft(e);
    if (!i) return !1;
    try {
      if (typeof t == `string`) {
        if (i.classList.contains(t) || (r && i.closest(`.` + t) !== null)) return !0;
      } else if (Je(i, t, r)) return !0;
    } catch {}
    return !!(n && (i.matches(n) || (r && i.closest(n) !== null)));
  }
  function pt(e, t) {
    return t.getId(e) !== -1;
  }
  function mt(e, t, n) {
    return e.tagName === `TITLE` && n.headTitleMutations ? !0 : t.getId(e) === -2;
  }
  function ht(e, t) {
    if (P(e)) return !1;
    let n = t.getId(e);
    if (!t.has(n)) return !0;
    let r = M.parentNode(e);
    return r && r.nodeType === e.DOCUMENT_NODE ? !1 : !r || ht(r, t);
  }
  function gt(e) {
    return !!e.changedTouches;
  }
  function _t(e = window) {
    (`NodeList` in e &&
      !e.NodeList.prototype.forEach &&
      (e.NodeList.prototype.forEach = Array.prototype.forEach),
      `DOMTokenList` in e &&
        !e.DOMTokenList.prototype.forEach &&
        (e.DOMTokenList.prototype.forEach = Array.prototype.forEach));
  }
  function vt(e, t) {
    return !!(e.nodeName === `IFRAME` && t.getMeta(e));
  }
  function yt(e, t) {
    return !!(
      e.nodeName === `LINK` &&
      e.nodeType === e.ELEMENT_NODE &&
      e.getAttribute &&
      e.getAttribute(`rel`) === `stylesheet` &&
      t.getMeta(e)
    );
  }
  function bt(e) {
    return e ? (`RRNodeType` in e && `shadowRoot` in e ? !!e.shadowRoot : !!M.shadowRoot(e)) : !1;
  }
  var xt = class {
    constructor() {
      (i(this, `id`, 1), i(this, `styleIDMap`, /* @__PURE__ */ new WeakMap()));
    }
    getId(e) {
      return this.styleIDMap.get(e) ?? -1;
    }
    has(e) {
      return this.styleIDMap.has(e);
    }
    add(e, t) {
      if (this.has(e)) return this.getId(e);
      let n;
      return ((n = t === void 0 ? this.id++ : t), this.styleIDMap.set(e, n), n);
    }
    reset() {
      ((this.styleIDMap = /* @__PURE__ */ new WeakMap()), (this.id = 1));
    }
    generateId() {
      return this.id++;
    }
  };
  function St(e) {
    let t = null;
    return (
      `getRootNode` in e &&
        M.getRootNode(e)?.nodeType === Node.DOCUMENT_FRAGMENT_NODE &&
        M.host(M.getRootNode(e)) &&
        (t = M.host(M.getRootNode(e))),
      t
    );
  }
  function Ct(e) {
    let t = e,
      n;
    for (; (n = St(t));) t = n;
    return t;
  }
  function wt(e) {
    let t = M.ownerDocument(e);
    if (!t) return !1;
    let n = Ct(e);
    return M.contains(t, n);
  }
  function Tt(e) {
    let t = M.ownerDocument(e);
    return t ? M.contains(t, e) || wt(e) : !1;
  }
  var Et = (e, t) => `${e}@${t}`,
    Dt = class {
      constructor() {
        (i(this, `frozen`, !1),
          i(this, `locked`, !1),
          i(this, `texts`, []),
          i(this, `attributes`, []),
          i(this, `attributeMap`, /* @__PURE__ */ new WeakMap()),
          i(this, `removes`, []),
          i(this, `mapRemoves`, []),
          i(this, `movedMap`, {}),
          i(this, `addedSet`, /* @__PURE__ */ new Set()),
          i(this, `movedSet`, /* @__PURE__ */ new Set()),
          i(this, `droppedSet`, /* @__PURE__ */ new Set()),
          i(this, `removesSubTreeCache`, /* @__PURE__ */ new Set()),
          i(this, `mutationCb`, void 0),
          i(this, `blockClass`, void 0),
          i(this, `blockSelector`, void 0),
          i(this, `maskTextClass`, void 0),
          i(this, `maskTextSelector`, void 0),
          i(this, `inlineStylesheet`, void 0),
          i(this, `maskInputOptions`, void 0),
          i(this, `maskTextFn`, void 0),
          i(this, `maskInputFn`, void 0),
          i(this, `keepIframeSrcFn`, void 0),
          i(this, `recordCanvas`, void 0),
          i(this, `inlineImages`, void 0),
          i(this, `slimDOMOptions`, void 0),
          i(this, `dataURLOptions`, void 0),
          i(this, `doc`, void 0),
          i(this, `mirror`, void 0),
          i(this, `iframeManager`, void 0),
          i(this, `stylesheetManager`, void 0),
          i(this, `shadowDomManager`, void 0),
          i(this, `processedNodeManager`, void 0),
          i(this, `processMutations`, (e) => {
            (e.forEach(this.processMutation), this.emit());
          }),
          i(this, `emit`, () => {
            if (this.frozen || this.locked) return;
            let e = [],
              t = /* @__PURE__ */ new Set();
            for (; this.mapRemoves.length;) this.mirror.removeNodeFromMap(this.mapRemoves.shift());
            for (let e of this.movedSet) {
              let t = M.parentNode(e);
              (!this.removesSubTreeCache.has(t) || this.movedSet.has(t)) && this.addedSet.add(e);
            }
            let n = null,
              r = null,
              i = -1,
              a = null,
              o = !1,
              s = /* @__PURE__ */ new Set(),
              c = this.addedSet.values(),
              l = c.next();
            for (; this.addedSet.size;) {
              if (n !== null && this.addedSet.has(M.previousSibling(n)))
                ((a = n), (n = M.previousSibling(n)));
              else {
                for (
                  this.addedSet.has(l.value) || (l = c.next()), n = l.value;
                  (r = M.parentNode(n)), this.addedSet.has(r);
                )
                  n = r;
                if (s.has(r)) r = null;
                else if (r) {
                  if (
                    (Tt(r)
                      ? ((o = At(this.droppedSet, r) || this.removesSubTreeCache.has(r)),
                        o && At(this.movedSet, n) && (o = !1))
                      : (o = !0),
                    this.addedSet.has(M.lastChild(r)))
                  )
                    ((n = M.lastChild(r)), (a = null));
                  else for (; (a = M.nextSibling(n)), this.addedSet.has(a);) n = a;
                  if (
                    ((i = P(r) ? this.mirror.getId(St(n)) : this.mirror.getId(r)),
                    i === -1 && r.nodeType === Node.DOCUMENT_FRAGMENT_NODE)
                  ) {
                    let e = M.host(r);
                    i = this.mirror.getId(e);
                  }
                }
              }
              if ((this.addedSet.delete(n), !r || i === -1)) {
                s.add(n);
                continue;
              }
              if (o) {
                this.droppedSet.add(n);
                continue;
              }
              let u = !1;
              if (n.nodeType === Node.TEXT_NODE) {
                let e = r.tagName;
                if (e === `TEXTAREA`) continue;
                e === `STYLE` && t.has(i) && (u = !0);
              }
              let d = a ? this.mirror.getId(a) : null;
              for (; d === -2;) ((a = a && M.nextSibling(a)), (d = a && this.mirror.getId(a)));
              if (d === -1) {
                (console.warn(
                  `Couldn't record new node. Couldn't find mirror id for nextSibling:`,
                  a,
                ),
                  (n = null));
                continue;
              }
              let f = it(n, {
                doc: this.doc,
                mirror: this.mirror,
                blockClass: this.blockClass,
                blockSelector: this.blockSelector,
                maskTextClass: this.maskTextClass,
                maskTextSelector: this.maskTextSelector,
                skipChild: !0,
                newlyAddedElement: !0,
                inlineStylesheet: this.inlineStylesheet,
                maskInputOptions: this.maskInputOptions,
                maskTextFn: this.maskTextFn,
                maskInputFn: this.maskInputFn,
                slimDOMOptions: this.slimDOMOptions,
                dataURLOptions: this.dataURLOptions,
                recordCanvas: this.recordCanvas,
                inlineImages: this.inlineImages,
                onSerialize: (e) => {
                  (vt(e, this.mirror) && this.iframeManager.addIframe(e),
                    yt(e, this.mirror) && this.stylesheetManager.trackLinkElement(e),
                    bt(n) && this.shadowDomManager.addShadowRoot(M.shadowRoot(n), this.doc));
                },
                onIframeLoad: (e, t) => {
                  (this.iframeManager.attachIframe(e, t),
                    this.shadowDomManager.observeAttachShadow(e));
                },
                onStylesheetLoad: (e, t) => {
                  this.stylesheetManager.attachLinkElement(e, t);
                },
                cssCaptured: u,
              });
              f && (e.push({ parentId: i, nextId: d, node: f }), t.add(f.id));
            }
            let u = {
              texts: this.texts
                .map((e) => {
                  let t = e.node,
                    n = M.parentNode(t);
                  return (
                    n && n.tagName === `TEXTAREA` && this.genTextAreaValueMutation(n),
                    { id: this.mirror.getId(t), value: e.value }
                  );
                })
                .filter((e) => !t.has(e.id))
                .filter((e) => this.mirror.has(e.id)),
              attributes: this.attributes
                .map((e) => {
                  let { attributes: t } = e;
                  if (typeof t.style == `string`) {
                    let n = JSON.stringify(e.styleDiff),
                      r = JSON.stringify(e._unchangedStyles);
                    n.length < t.style.length &&
                      (n + r).split(`var(`).length === t.style.split(`var(`).length &&
                      (t.style = e.styleDiff);
                  }
                  return { id: this.mirror.getId(e.node), attributes: t };
                })
                .filter((e) => !t.has(e.id))
                .filter((e) => this.mirror.has(e.id)),
              removes: this.removes,
              adds: e,
            };
            (u.texts.length || u.attributes.length || u.removes.length || u.adds.length) &&
              ((this.texts = []),
              (this.attributes = []),
              (this.attributeMap = /* @__PURE__ */ new WeakMap()),
              (this.removes = []),
              (this.addedSet = /* @__PURE__ */ new Set()),
              (this.movedSet = /* @__PURE__ */ new Set()),
              (this.droppedSet = /* @__PURE__ */ new Set()),
              (this.removesSubTreeCache = /* @__PURE__ */ new Set()),
              (this.movedMap = {}),
              this.mutationCb(u));
          }),
          i(this, `genTextAreaValueMutation`, (e) => {
            let t = this.attributeMap.get(e);
            t ||
              ((t = { node: e, attributes: {}, styleDiff: {}, _unchangedStyles: {} }),
              this.attributes.push(t),
              this.attributeMap.set(e, t));
            let n = Array.from(M.childNodes(e), (e) => M.textContent(e) || ``).join(``);
            t.attributes.value = he({
              element: e,
              maskInputOptions: this.maskInputOptions,
              tagName: e.tagName,
              type: ve(e),
              value: n,
              maskInputFn: this.maskInputFn,
            });
          }),
          i(this, `processMutation`, (e) => {
            if (!mt(e.target, this.mirror, this.slimDOMOptions))
              switch (e.type) {
                case `characterData`: {
                  let t = M.textContent(e.target);
                  !G(e.target, this.blockClass, this.blockSelector, !1) &&
                    t !== e.oldValue &&
                    this.texts.push({
                      value:
                        Ye(e.target, this.maskTextClass, this.maskTextSelector, !0) && t
                          ? this.maskTextFn
                            ? this.maskTextFn(t, ft(e.target))
                            : t.replace(/[\S]/g, `*`)
                          : t,
                      node: e.target,
                    });
                  break;
                }
                case `attributes`: {
                  let t = e.target,
                    n = B(t.tagName),
                    r = e.attributeName,
                    i = e.target.getAttribute(r);
                  if (r === `value`) {
                    let e = ve(t);
                    i = he({
                      element: t,
                      maskInputOptions: this.maskInputOptions,
                      tagName: t.tagName,
                      type: e,
                      value: i,
                      maskInputFn: this.maskInputFn,
                    });
                  }
                  if (G(e.target, this.blockClass, this.blockSelector, !1) || i === e.oldValue)
                    return;
                  let a = this.attributeMap.get(e.target);
                  if (n === `iframe` && r === `src` && !this.keepIframeSrcFn(i)) {
                    if (!t.contentDocument) r = `rr_src`;
                    else return;
                  }
                  if (
                    (a ||
                      ((a = {
                        node: e.target,
                        attributes: {},
                        styleDiff: {},
                        _unchangedStyles: {},
                      }),
                      this.attributes.push(a),
                      this.attributeMap.set(e.target, a)),
                    r === `type` &&
                      n === `input` &&
                      (e.oldValue || ``).toLowerCase() === `password` &&
                      t.setAttribute(`data-rr-is-password`, `true`),
                    !Ke(n, r, i))
                  ) {
                    if (((a.attributes[r] = Ge(this.doc, n, B(r), i)), r === `style`)) {
                      let n = this.doc.createElement(`span`);
                      e.oldValue && (n.style.cssText = e.oldValue);
                      for (let e of Array.from(t.style)) {
                        let r = t.style.getPropertyValue(e),
                          i = t.style.getPropertyPriority(e);
                        r !== n.style.getPropertyValue(e) || i !== n.style.getPropertyPriority(e)
                          ? i === ``
                            ? (a.styleDiff[e] = r)
                            : (a.styleDiff[e] = [r, i])
                          : (a._unchangedStyles[e] = [r, i]);
                      }
                      for (let e of Array.from(n.style))
                        t.style.getPropertyValue(e) === `` && (a.styleDiff[e] = !1);
                    } else
                      r === `open` &&
                        t.tagName === `DIALOG` &&
                        (t.matches(`dialog:modal`)
                          ? (a.attributes.rr_open_mode = `modal`)
                          : (a.attributes.rr_open_mode = `non-modal`));
                  }
                  break;
                }
                case `childList`:
                  if (G(e.target, this.blockClass, this.blockSelector, !0)) return;
                  if (e.target.tagName === `TEXTAREA`) {
                    this.genTextAreaValueMutation(e.target);
                    return;
                  }
                  (e.addedNodes.forEach((t) => this.genAdds(t, e.target)),
                    e.removedNodes.forEach((t) => {
                      Tt(t) || this.shadowDomManager.removeShadowRootsIn(t);
                      let n = this.mirror.getId(t),
                        r = P(e.target)
                          ? this.mirror.getId(M.host(e.target))
                          : this.mirror.getId(e.target);
                      G(e.target, this.blockClass, this.blockSelector, !1) ||
                        mt(t, this.mirror, this.slimDOMOptions) ||
                        !pt(t, this.mirror) ||
                        (this.addedSet.has(t)
                          ? (Ot(this.addedSet, t), this.droppedSet.add(t))
                          : (this.addedSet.has(e.target) && n === -1) ||
                            ht(e.target, this.mirror) ||
                            (this.movedSet.has(t) && this.movedMap[Et(n, r)]
                              ? Ot(this.movedSet, t)
                              : (this.removes.push({
                                  parentId: r,
                                  id: n,
                                  isShadow: P(e.target) && F(e.target) ? !0 : void 0,
                                }),
                                kt(t, this.removesSubTreeCache))),
                        this.mapRemoves.push(t));
                    }));
              }
          }),
          i(this, `genAdds`, (e, t) => {
            if (
              !this.processedNodeManager.inOtherBuffer(e, this) &&
              !(this.addedSet.has(e) || this.movedSet.has(e))
            ) {
              if (this.mirror.hasNode(e)) {
                if (mt(e, this.mirror, this.slimDOMOptions)) return;
                this.movedSet.add(e);
                let n = null;
                (t && this.mirror.hasNode(t) && (n = this.mirror.getId(t)),
                  n && n !== -1 && (this.movedMap[Et(this.mirror.getId(e), n)] = !0));
              } else (this.addedSet.add(e), this.droppedSet.delete(e));
              G(e, this.blockClass, this.blockSelector, !1) ||
                (M.childNodes(e).forEach((e) => this.genAdds(e)),
                bt(e) &&
                  M.childNodes(M.shadowRoot(e)).forEach((t) => {
                    (this.processedNodeManager.add(t, this), this.genAdds(t, e));
                  }));
            }
          }));
      }
      init(e) {
        [
          `mutationCb`,
          `blockClass`,
          `blockSelector`,
          `maskTextClass`,
          `maskTextSelector`,
          `inlineStylesheet`,
          `maskInputOptions`,
          `maskTextFn`,
          `maskInputFn`,
          `keepIframeSrcFn`,
          `recordCanvas`,
          `inlineImages`,
          `slimDOMOptions`,
          `dataURLOptions`,
          `doc`,
          `mirror`,
          `iframeManager`,
          `stylesheetManager`,
          `shadowDomManager`,
          `processedNodeManager`,
        ].forEach((t) => {
          this[t] = e[t];
        });
      }
      freeze() {
        this.frozen = !0;
      }
      unfreeze() {
        ((this.frozen = !1), this.emit());
      }
      isFrozen() {
        return this.frozen;
      }
      lock() {
        this.locked = !0;
      }
      unlock() {
        ((this.locked = !1), this.emit());
      }
    };
  function Ot(e, t) {
    (e.delete(t), M.childNodes(t).forEach((t) => Ot(e, t)));
  }
  function kt(e, t) {
    let n = [e];
    for (; n.length;) {
      let e = n.pop();
      t.has(e) || (t.add(e), M.childNodes(e).forEach((e) => n.push(e)));
    }
  }
  function At(e, t) {
    return e.size !== 0 && jt(e, t);
  }
  function jt(e, t) {
    if (e.has(t)) return !0;
    let n = M.parentNode(t);
    return n ? jt(e, n) : !1;
  }
  var Mt;
  function Nt(e) {
    Mt = e;
  }
  function Pt() {
    Mt = void 0;
  }
  var K = (e) =>
      Mt
        ? (...t) => {
            try {
              return e(...t);
            } catch (e) {
              if (Mt && Mt(e) === !0) return;
              throw e;
            }
          }
        : e,
    q = /* @__PURE__ */ new Set();
  function Ft(e) {
    try {
      if (`composedPath` in e) {
        let t = e.composedPath();
        if (t.length) return t[0];
      } else if (`path` in e && e.path.length) return e.path[0];
    } catch {}
    return e && e.target;
  }
  function It(e, t) {
    let n = new Dt();
    (q.add(n), n.init(e));
    let [r, i] = ce(),
      a = new r(K(n.processMutations.bind(n)));
    return (
      a.observe(t, {
        attributes: !0,
        attributeOldValue: !0,
        characterData: !0,
        characterDataOldValue: !0,
        childList: !0,
        subtree: !0,
      }),
      () => {
        (a.disconnect(), q.delete(n), i());
      }
    );
  }
  function Lt({ mousemoveCb: e, sampling: t, doc: n, mirror: r }) {
    if (t.mousemove === !1) return () => {};
    let i = typeof t.mousemove == `number` ? t.mousemove : 50,
      a = typeof t.mousemoveCallback == `number` ? t.mousemoveCallback : 500,
      s = [],
      c,
      l = st(
        K((t) => {
          let n = Date.now() - c;
          (e(
            s.map((e) => ((e.timeOffset -= n), e)),
            t,
          ),
            (s = []),
            (c = null));
        }),
        a,
      ),
      u = K(
        st(
          K((e) => {
            let t = Ft(e),
              { clientX: n, clientY: i } = gt(e) ? e.changedTouches[0] : e;
            (c || (c = le()),
              s.push({ x: n, y: i, id: r.getId(t), timeOffset: le() - c }),
              l(
                typeof DragEvent < `u` && e instanceof DragEvent
                  ? o.Drag
                  : e instanceof MouseEvent
                    ? o.MouseMove
                    : o.TouchMove,
              ));
          }),
          i,
          { trailing: !1 },
        ),
      ),
      d = [U(`mousemove`, u, n), U(`touchmove`, u, n), U(`drag`, u, n)];
    return K(() => {
      d.forEach((e) => e());
    });
  }
  function Rt({
    mouseInteractionCb: e,
    doc: t,
    mirror: n,
    blockClass: r,
    blockSelector: i,
    sampling: a,
  }) {
    if (a.mouseInteraction === !1) return () => {};
    let o = a.mouseInteraction === !0 || a.mouseInteraction === void 0 ? {} : a.mouseInteraction,
      l = [],
      u = null,
      d = (t) => (a) => {
        let o = Ft(a);
        if (G(o, r, i, !0)) return;
        let l = null,
          d = t;
        if (`pointerType` in a) {
          switch (a.pointerType) {
            case `mouse`:
              l = c.Mouse;
              break;
            case `touch`:
              l = c.Touch;
              break;
            case `pen`:
              l = c.Pen;
          }
          l === c.Touch
            ? s[t] === s.MouseDown
              ? (d = `TouchStart`)
              : s[t] === s.MouseUp && (d = `TouchEnd`)
            : c.Pen;
        } else gt(a) && (l = c.Touch);
        l === null
          ? s[t] === s.Click && ((l = u), (u = null))
          : ((u = l),
            ((d.startsWith(`Touch`) && l === c.Touch) ||
              (d.startsWith(`Mouse`) && l === c.Mouse)) &&
              (l = null));
        let f = gt(a) ? a.changedTouches[0] : a;
        if (!f) return;
        let p = n.getId(o),
          { clientX: m, clientY: h } = f;
        K(e)({ type: s[d], id: p, x: m, y: h, ...(l !== null && { pointerType: l }) });
      };
    return (
      Object.keys(s)
        .filter((e) => Number.isNaN(Number(e)) && !e.endsWith(`_Departed`) && o[e] !== !1)
        .forEach((e) => {
          let n = B(e),
            r = d(e);
          if (window.PointerEvent)
            switch (s[e]) {
              case s.MouseDown:
              case s.MouseUp:
                n = n.replace(`mouse`, `pointer`);
                break;
              case s.TouchStart:
              case s.TouchEnd:
                return;
            }
          l.push(U(n, r, t));
        }),
      K(() => {
        l.forEach((e) => e());
      })
    );
  }
  function zt({ scrollCb: e, doc: t, mirror: n, blockClass: r, blockSelector: i, sampling: a }) {
    return U(
      `scroll`,
      K(
        st(
          K((a) => {
            let o = Ft(a);
            if (!o || G(o, r, i, !0)) return;
            let s = n.getId(o);
            if (o === t && t.defaultView) {
              let n = lt(t.defaultView);
              e({ id: s, x: n.left, y: n.top });
            } else e({ id: s, x: o.scrollLeft, y: o.scrollTop });
          }),
          a.scroll || 100,
        ),
      ),
      t,
    );
  }
  function Bt({ viewportResizeCb: e }, { win: t }) {
    let n = -1,
      r = -1;
    return U(
      `resize`,
      K(
        st(
          K(() => {
            let t = ut(),
              i = dt();
            (n !== t || r !== i) && (e({ width: Number(i), height: Number(t) }), (n = t), (r = i));
          }),
          200,
        ),
      ),
      t,
    );
  }
  var Vt = [`INPUT`, `TEXTAREA`, `SELECT`],
    Ht = /* @__PURE__ */ new WeakMap();
  function Ut({
    inputCb: e,
    doc: t,
    mirror: n,
    blockClass: r,
    blockSelector: i,
    ignoreClass: a,
    ignoreSelector: o,
    maskInputOptions: s,
    maskInputFn: c,
    sampling: l,
    userTriggeredOnInput: u,
  }) {
    function d(e) {
      let n = Ft(e),
        l = e.isTrusted,
        d = n && n.tagName;
      if (
        (n && d === `OPTION` && (n = M.parentElement(n)),
        !n ||
          !d ||
          Vt.indexOf(d) < 0 ||
          G(n, r, i, !0) ||
          n.classList.contains(a) ||
          (o && n.matches(o)))
      )
        return;
      let p = n.value,
        m = !1,
        h = ve(n) || ``;
      (h === `radio` || h === `checkbox`
        ? (m = n.checked)
        : (s[d.toLowerCase()] || s[h]) &&
          (p = he({
            element: n,
            maskInputOptions: s,
            tagName: d,
            type: h,
            value: p,
            maskInputFn: c,
          })),
        f(n, u ? { text: p, isChecked: m, userTriggered: l } : { text: p, isChecked: m }));
      let g = n.name;
      h === `radio` &&
        g &&
        m &&
        t.querySelectorAll(`input[type="radio"][name="${g}"]`).forEach((e) => {
          if (e !== n) {
            let t = e.value;
            f(e, u ? { text: t, isChecked: !m, userTriggered: !1 } : { text: t, isChecked: !m });
          }
        });
    }
    function f(t, r) {
      let i = Ht.get(t);
      if (!i || i.text !== r.text || i.isChecked !== r.isChecked) {
        Ht.set(t, r);
        let i = n.getId(t);
        K(e)({ ...r, id: i });
      }
    }
    let p = (l.input === `last` ? [`change`] : [`input`, `change`]).map((e) => U(e, K(d), t)),
      m = t.defaultView;
    if (!m)
      return () => {
        p.forEach((e) => e());
      };
    let h = m.Object.getOwnPropertyDescriptor(m.HTMLInputElement.prototype, `value`),
      g = [
        [m.HTMLInputElement.prototype, `value`],
        [m.HTMLInputElement.prototype, `checked`],
        [m.HTMLSelectElement.prototype, `value`],
        [m.HTMLTextAreaElement.prototype, `value`],
        [m.HTMLSelectElement.prototype, `selectedIndex`],
        [m.HTMLOptionElement.prototype, `selected`],
      ];
    return (
      h &&
        h.set &&
        p.push(
          ...g.map((e) =>
            ct(
              e[0],
              e[1],
              {
                set() {
                  K(d)({ target: this, isTrusted: !1 });
                },
              },
              !1,
              m,
            ),
          ),
        ),
      K(() => {
        p.forEach((e) => e());
      })
    );
  }
  function Wt(e) {
    let t = [];
    function n(e, t) {
      if (
        (en(`CSSGroupingRule`) && e.parentRule instanceof CSSGroupingRule) ||
        (en(`CSSMediaRule`) && e.parentRule instanceof CSSMediaRule) ||
        (en(`CSSSupportsRule`) && e.parentRule instanceof CSSSupportsRule) ||
        (en(`CSSConditionRule`) && e.parentRule instanceof CSSConditionRule)
      ) {
        let r = Array.from(e.parentRule.cssRules).indexOf(e);
        return (t.unshift(r), n(e.parentRule, t));
      }
      if (e.parentStyleSheet) {
        let n = Array.from(e.parentStyleSheet.cssRules).indexOf(e);
        t.unshift(n);
      }
      return t;
    }
    return n(e, t);
  }
  function J(e, t, n) {
    let r, i;
    return e
      ? (e.ownerNode ? (r = t.getId(e.ownerNode)) : (i = n.getId(e)), { styleId: i, id: r })
      : {};
  }
  function Gt({ styleSheetRuleCb: e, mirror: t, stylesheetManager: n }, { win: r }) {
    if (!r.CSSStyleSheet || !r.CSSStyleSheet.prototype) return () => {};
    let i = r.CSSStyleSheet.prototype.insertRule;
    ((r.CSSStyleSheet.prototype.insertRule = new Proxy(i, {
      apply: K((r, i, a) => {
        let [o, s] = a,
          { id: c, styleId: l } = J(i, t, n.styleMirror);
        return (
          ((c && c !== -1) || (l && l !== -1)) &&
            e({ id: c, styleId: l, adds: [{ rule: o, index: s }] }),
          r.apply(i, a)
        );
      }),
    })),
      (r.CSSStyleSheet.prototype.addRule = function (e, t, n = this.cssRules.length) {
        let i = `${e} { ${t} }`;
        return r.CSSStyleSheet.prototype.insertRule.apply(this, [i, n]);
      }));
    let a = r.CSSStyleSheet.prototype.deleteRule;
    ((r.CSSStyleSheet.prototype.deleteRule = new Proxy(a, {
      apply: K((r, i, a) => {
        let [o] = a,
          { id: s, styleId: c } = J(i, t, n.styleMirror);
        return (
          ((s && s !== -1) || (c && c !== -1)) && e({ id: s, styleId: c, removes: [{ index: o }] }),
          r.apply(i, a)
        );
      }),
    })),
      (r.CSSStyleSheet.prototype.removeRule = function (e) {
        return r.CSSStyleSheet.prototype.deleteRule.apply(this, [e]);
      }));
    let o;
    r.CSSStyleSheet.prototype.replace &&
      ((o = r.CSSStyleSheet.prototype.replace),
      (r.CSSStyleSheet.prototype.replace = new Proxy(o, {
        apply: K((r, i, a) => {
          let [o] = a,
            { id: s, styleId: c } = J(i, t, n.styleMirror);
          return (
            ((s && s !== -1) || (c && c !== -1)) && e({ id: s, styleId: c, replace: o }),
            r.apply(i, a)
          );
        }),
      })));
    let s;
    r.CSSStyleSheet.prototype.replaceSync &&
      ((s = r.CSSStyleSheet.prototype.replaceSync),
      (r.CSSStyleSheet.prototype.replaceSync = new Proxy(s, {
        apply: K((r, i, a) => {
          let [o] = a,
            { id: s, styleId: c } = J(i, t, n.styleMirror);
          return (
            ((s && s !== -1) || (c && c !== -1)) && e({ id: s, styleId: c, replaceSync: o }),
            r.apply(i, a)
          );
        }),
      })));
    let c = {};
    tn(`CSSGroupingRule`)
      ? (c.CSSGroupingRule = r.CSSGroupingRule)
      : (tn(`CSSMediaRule`) && (c.CSSMediaRule = r.CSSMediaRule),
        tn(`CSSConditionRule`) && (c.CSSConditionRule = r.CSSConditionRule),
        tn(`CSSSupportsRule`) && (c.CSSSupportsRule = r.CSSSupportsRule));
    let l = {};
    return (
      Object.entries(c).forEach(([r, i]) => {
        ((l[r] = { insertRule: i.prototype.insertRule, deleteRule: i.prototype.deleteRule }),
          (i.prototype.insertRule = new Proxy(l[r].insertRule, {
            apply: K((r, i, a) => {
              let [o, s] = a,
                { id: c, styleId: l } = J(i.parentStyleSheet, t, n.styleMirror);
              return (
                ((c && c !== -1) || (l && l !== -1)) &&
                  e({ id: c, styleId: l, adds: [{ rule: o, index: [...Wt(i), s || 0] }] }),
                r.apply(i, a)
              );
            }),
          })),
          (i.prototype.deleteRule = new Proxy(l[r].deleteRule, {
            apply: K((r, i, a) => {
              let [o] = a,
                { id: s, styleId: c } = J(i.parentStyleSheet, t, n.styleMirror);
              return (
                ((s && s !== -1) || (c && c !== -1)) &&
                  e({ id: s, styleId: c, removes: [{ index: [...Wt(i), o] }] }),
                r.apply(i, a)
              );
            }),
          })));
      }),
      K(() => {
        ((r.CSSStyleSheet.prototype.insertRule = i),
          (r.CSSStyleSheet.prototype.deleteRule = a),
          o && (r.CSSStyleSheet.prototype.replace = o),
          s && (r.CSSStyleSheet.prototype.replaceSync = s),
          Object.entries(c).forEach(([e, t]) => {
            ((t.prototype.insertRule = l[e].insertRule),
              (t.prototype.deleteRule = l[e].deleteRule));
          }));
      })
    );
  }
  function Kt({ mirror: e, stylesheetManager: t }, n) {
    let r = null;
    r = n.nodeName === `#document` ? e.getId(n) : e.getId(M.host(n));
    let i =
        n.nodeName === `#document`
          ? n.defaultView?.Document
          : n.ownerDocument?.defaultView?.ShadowRoot,
      a = i?.prototype
        ? Object.getOwnPropertyDescriptor(i?.prototype, `adoptedStyleSheets`)
        : void 0;
    return r === null || r === -1 || !i || !a
      ? () => {}
      : (Object.defineProperty(n, 'adoptedStyleSheets', {
          configurable: a.configurable,
          enumerable: a.enumerable,
          get() {
            return a.get?.call(this);
          },
          set(e) {
            let n = a.set?.call(this, e);
            if (r !== null && r !== -1)
              try {
                t.adoptStyleSheets(e, r);
              } catch {}
            return n;
          },
        }),
        K(() => {
          Object.defineProperty(n, 'adoptedStyleSheets', {
            configurable: a.configurable,
            enumerable: a.enumerable,
            get: a.get,
            set: a.set,
          });
        }));
  }
  function qt(
    { styleDeclarationCb: e, mirror: t, ignoreCSSAttributes: n, stylesheetManager: r },
    { win: i },
  ) {
    let a = i.CSSStyleDeclaration.prototype.setProperty;
    i.CSSStyleDeclaration.prototype.setProperty = new Proxy(a, {
      apply: K((i, o, s) => {
        let [c, l, u] = s;
        if (n.has(c)) return a.apply(o, [c, l, u]);
        let { id: d, styleId: f } = J(o.parentRule?.parentStyleSheet, t, r.styleMirror);
        return (
          ((d && d !== -1) || (f && f !== -1)) &&
            e({
              id: d,
              styleId: f,
              set: { property: c, value: l, priority: u },
              index: Wt(o.parentRule),
            }),
          i.apply(o, s)
        );
      }),
    });
    let o = i.CSSStyleDeclaration.prototype.removeProperty;
    return (
      (i.CSSStyleDeclaration.prototype.removeProperty = new Proxy(o, {
        apply: K((i, a, s) => {
          let [c] = s;
          if (n.has(c)) return o.apply(a, [c]);
          let { id: l, styleId: u } = J(a.parentRule?.parentStyleSheet, t, r.styleMirror);
          return (
            ((l && l !== -1) || (u && u !== -1)) &&
              e({ id: l, styleId: u, remove: { property: c }, index: Wt(a.parentRule) }),
            i.apply(a, s)
          );
        }),
      })),
      K(() => {
        ((i.CSSStyleDeclaration.prototype.setProperty = a),
          (i.CSSStyleDeclaration.prototype.removeProperty = o));
      })
    );
  }
  function Jt({
    mediaInteractionCb: e,
    blockClass: t,
    blockSelector: n,
    mirror: r,
    sampling: i,
    doc: a,
  }) {
    let o = K((a) =>
        st(
          K((i) => {
            let o = Ft(i);
            if (!o || !(o instanceof HTMLMediaElement) || G(o, t, n, !0)) return;
            let { currentTime: s, volume: c, muted: l, playbackRate: u, loop: d } = o;
            e({
              type: a,
              id: r.getId(o),
              currentTime: s,
              volume: c,
              muted: l,
              playbackRate: u,
              loop: d,
            });
          }),
          i.media || 500,
        ),
      ),
      s = [
        U(`play`, o(u.Play), a),
        U(`pause`, o(u.Pause), a),
        U(`seeked`, o(u.Seeked), a),
        U(`volumechange`, o(u.VolumeChange), a),
        U(`ratechange`, o(u.RateChange), a),
      ];
    return K(() => {
      s.forEach((e) => e());
    });
  }
  function Yt({ fontCb: e, doc: t }) {
    let n = t.defaultView;
    if (!n) return () => {};
    let r = [],
      i = /* @__PURE__ */ new WeakMap(),
      a = n.FontFace;
    n.FontFace = function (e, t, n) {
      let r = new a(e, t, n);
      return (
        i.set(r, {
          family: e,
          buffer: typeof t != `string`,
          descriptors: n,
          fontSource: typeof t == `string` ? t : JSON.stringify(Array.from(new Uint8Array(t))),
        }),
        r
      );
    };
    let o = j(t.fonts, `add`, function (t) {
      return function (n) {
        return (
          setTimeout(
            K(() => {
              let t = i.get(n);
              t && (e(t), i.delete(n));
            }),
            0,
          ),
          t.apply(this, [n])
        );
      };
    });
    return (
      r.push(() => {
        n.FontFace = a;
      }),
      r.push(o),
      K(() => {
        r.forEach((e) => e());
      })
    );
  }
  function Xt(e) {
    let { doc: t, mirror: n, blockClass: r, blockSelector: i, selectionCb: a } = e,
      o = !0,
      s = K(() => {
        let e = t.getSelection();
        if (!e || (o && e?.isCollapsed)) return;
        o = e.isCollapsed || !1;
        let s = [],
          c = e.rangeCount || 0;
        for (let t = 0; t < c; t++) {
          let {
            startContainer: a,
            startOffset: o,
            endContainer: c,
            endOffset: l,
          } = e.getRangeAt(t);
          G(a, r, i, !0) ||
            G(c, r, i, !0) ||
            s.push({ start: n.getId(a), startOffset: o, end: n.getId(c), endOffset: l });
        }
        a({ ranges: s });
      });
    return (s(), U(`selectionchange`, s));
  }
  function Zt({ doc: e, customElementCb: t }) {
    let n = e.defaultView;
    return !n || !n.customElements
      ? () => {}
      : j(n.customElements, `define`, function (e) {
          return function (n, r, i) {
            try {
              t({ define: { name: n } });
            } catch {
              console.warn(`Custom element callback failed for ${n}`);
            }
            return e.apply(this, [n, r, i]);
          };
        });
  }
  function Qt(e, t) {
    let {
      mutationCb: n,
      mousemoveCb: r,
      mouseInteractionCb: i,
      scrollCb: a,
      viewportResizeCb: o,
      inputCb: s,
      mediaInteractionCb: c,
      styleSheetRuleCb: l,
      styleDeclarationCb: u,
      canvasMutationCb: d,
      fontCb: f,
      selectionCb: p,
      customElementCb: m,
    } = e;
    ((e.mutationCb = (...e) => {
      (t.mutation && t.mutation(...e), n(...e));
    }),
      (e.mousemoveCb = (...e) => {
        (t.mousemove && t.mousemove(...e), r(...e));
      }),
      (e.mouseInteractionCb = (...e) => {
        (t.mouseInteraction && t.mouseInteraction(...e), i(...e));
      }),
      (e.scrollCb = (...e) => {
        (t.scroll && t.scroll(...e), a(...e));
      }),
      (e.viewportResizeCb = (...e) => {
        (t.viewportResize && t.viewportResize(...e), o(...e));
      }),
      (e.inputCb = (...e) => {
        (t.input && t.input(...e), s(...e));
      }),
      (e.mediaInteractionCb = (...e) => {
        (t.mediaInteaction && t.mediaInteaction(...e), c(...e));
      }),
      (e.styleSheetRuleCb = (...e) => {
        (t.styleSheetRule && t.styleSheetRule(...e), l(...e));
      }),
      (e.styleDeclarationCb = (...e) => {
        (t.styleDeclaration && t.styleDeclaration(...e), u(...e));
      }),
      (e.canvasMutationCb = (...e) => {
        (t.canvasMutation && t.canvasMutation(...e), d(...e));
      }),
      (e.fontCb = (...e) => {
        (t.font && t.font(...e), f(...e));
      }),
      (e.selectionCb = (...e) => {
        (t.selection && t.selection(...e), p(...e));
      }),
      (e.customElementCb = (...e) => {
        (t.customElement && t.customElement(...e), m(...e));
      }));
  }
  function $t(e, t = {}) {
    let n = e.doc.defaultView;
    if (!n) return () => {};
    Qt(e, t);
    let r;
    e.recordDOM && (r = It(e, e.doc));
    let i = Lt(e),
      a = Rt(e),
      o = zt(e),
      s = Bt(e, { win: n }),
      c = Ut(e),
      l = Jt(e),
      u = () => {},
      d = () => {},
      f = () => {},
      p = () => {};
    e.recordDOM &&
      ((u = Gt(e, { win: n })),
      (d = Kt(e, e.doc)),
      (f = qt(e, { win: n })),
      e.collectFonts && (p = Yt(e)));
    let m = Xt(e),
      h = Zt(e),
      g = [];
    for (let t of e.plugins) g.push(t.observer(t.callback, n, t.options));
    return K(() => {
      (r?.(), i(), a(), o(), s(), c(), l(), u(), d(), f(), p(), m(), h(), g.forEach((e) => e()));
    });
  }
  function en(e) {
    return window[e] !== void 0;
  }
  function tn(e) {
    return !!(
      window[e] !== void 0 &&
      window[e].prototype &&
      `insertRule` in window[e].prototype &&
      `deleteRule` in window[e].prototype
    );
  }
  var nn = class {
      constructor(e) {
        (i(this, `generateIdFn`, void 0),
          i(this, `iframeIdToRemoteIdMap`, /* @__PURE__ */ new WeakMap()),
          i(this, `iframeRemoteIdToIdMap`, /* @__PURE__ */ new WeakMap()),
          (this.generateIdFn = e));
      }
      getId(e, t, n, r) {
        let i = n || this.getIdToRemoteIdMap(e),
          a = r || this.getRemoteIdToIdMap(e),
          o = i.get(t);
        return (o || ((o = this.generateIdFn()), i.set(t, o), a.set(o, t)), o);
      }
      getIds(e, t) {
        let n = this.getIdToRemoteIdMap(e),
          r = this.getRemoteIdToIdMap(e);
        return t.map((t) => this.getId(e, t, n, r));
      }
      getRemoteId(e, t, n) {
        let r = n || this.getRemoteIdToIdMap(e);
        return typeof t == `number` ? r.get(t) || -1 : t;
      }
      getRemoteIds(e, t) {
        let n = this.getRemoteIdToIdMap(e);
        return t.map((t) => this.getRemoteId(e, t, n));
      }
      reset(e) {
        e
          ? (this.iframeIdToRemoteIdMap.delete(e), this.iframeRemoteIdToIdMap.delete(e))
          : ((this.iframeIdToRemoteIdMap = /* @__PURE__ */ new WeakMap()),
            (this.iframeRemoteIdToIdMap = /* @__PURE__ */ new WeakMap()));
      }
      getIdToRemoteIdMap(e) {
        let t = this.iframeIdToRemoteIdMap.get(e);
        return (t || ((t = /* @__PURE__ */ new Map()), this.iframeIdToRemoteIdMap.set(e, t)), t);
      }
      getRemoteIdToIdMap(e) {
        let t = this.iframeRemoteIdToIdMap.get(e);
        return (t || ((t = /* @__PURE__ */ new Map()), this.iframeRemoteIdToIdMap.set(e, t)), t);
      }
    },
    rn = class {
      constructor(e) {
        (i(this, `iframes`, /* @__PURE__ */ new WeakMap()),
          i(this, `crossOriginIframeMap`, /* @__PURE__ */ new WeakMap()),
          i(this, `crossOriginIframeMirror`, new nn(Fe)),
          i(this, `crossOriginIframeStyleMirror`, void 0),
          i(this, `crossOriginIframeRootIdMap`, /* @__PURE__ */ new WeakMap()),
          i(this, `mirror`, void 0),
          i(this, `mutationCb`, void 0),
          i(this, `wrappedEmit`, void 0),
          i(this, `loadListener`, void 0),
          i(this, `unloadListener`, void 0),
          i(this, `attachedWindows`, /* @__PURE__ */ new Map()),
          i(this, `messageHandler`, (e) => this.handleMessage(e)),
          i(this, `stylesheetManager`, void 0),
          i(this, `recordCrossOriginIframes`, void 0),
          (this.mutationCb = e.mutationCb),
          (this.wrappedEmit = e.wrappedEmit),
          (this.stylesheetManager = e.stylesheetManager),
          (this.recordCrossOriginIframes = e.recordCrossOriginIframes),
          (this.crossOriginIframeStyleMirror = new nn(
            this.stylesheetManager.styleMirror.generateId.bind(this.stylesheetManager.styleMirror),
          )),
          (this.mirror = e.mirror),
          this.recordCrossOriginIframes && window.addEventListener(`message`, this.messageHandler));
      }
      addIframe(e) {
        (this.iframes.set(e, !0),
          e.contentWindow && this.crossOriginIframeMap.set(e.contentWindow, e));
      }
      addLoadListener(e) {
        this.loadListener = e;
      }
      addUnloadListener(e) {
        this.unloadListener = e;
      }
      attachIframe(e, t) {
        (this.mutationCb({
          adds: [{ parentId: this.mirror.getId(e), nextId: null, node: t }],
          removes: [],
          texts: [],
          attributes: [],
          isAttachIframe: !0,
        }),
          this.watchIframeWindow(e),
          this.loadListener?.(e),
          e.contentDocument &&
            e.contentDocument.adoptedStyleSheets &&
            e.contentDocument.adoptedStyleSheets.length > 0 &&
            this.stylesheetManager.adoptStyleSheets(
              e.contentDocument.adoptedStyleSheets,
              this.mirror.getId(e.contentDocument),
            ));
      }
      destroy() {
        (window.removeEventListener(`message`, this.messageHandler),
          this.attachedWindows.forEach((e) => e()));
      }
      watchIframeWindow(e) {
        let t = e.contentWindow;
        if (!t || this.attachedWindows.has(t)) return;
        let n = [],
          r = () => {
            (this.attachedWindows.delete(t),
              n.forEach((e) => {
                try {
                  e();
                } catch {}
              }));
          };
        (this.attachedWindows.set(t, r),
          this.recordCrossOriginIframes && n.push(U(`message`, this.messageHandler, t)),
          n.push(
            U(
              `pagehide`,
              (e) => {
                if (e.persisted) return;
                let n = t.document;
                (r(), this.unloadListener?.(n));
              },
              t,
            ),
          ));
      }
      handleMessage(e) {
        let t = e;
        if (t.data.type !== `rrweb` || t.origin !== t.data.origin || !e.source) return;
        let n = this.crossOriginIframeMap.get(e.source);
        if (!n) return;
        let r = this.transformCrossOriginEvent(n, t.data.event);
        r && this.wrappedEmit(r, t.data.isCheckout);
      }
      transformCrossOriginEvent(e, t) {
        switch (t.type) {
          case a.FullSnapshot: {
            (this.crossOriginIframeMirror.reset(e),
              this.crossOriginIframeStyleMirror.reset(e),
              this.replaceIdOnNode(t.data.node, e));
            let n = t.data.node.id;
            return (
              this.crossOriginIframeRootIdMap.set(e, n),
              this.patchRootIdOnNode(t.data.node, n),
              {
                timestamp: t.timestamp,
                type: a.IncrementalSnapshot,
                data: {
                  source: o.Mutation,
                  adds: [{ parentId: this.mirror.getId(e), nextId: null, node: t.data.node }],
                  removes: [],
                  texts: [],
                  attributes: [],
                  isAttachIframe: !0,
                },
              }
            );
          }
          case a.Meta:
          case a.Load:
          case a.DomContentLoaded:
            return !1;
          case a.Annotation:
          case a.Plugin:
            return t;
          case a.Custom:
            return (
              this.replaceIds(t.data.payload, e, [`id`, `parentId`, `previousId`, `nextId`]), t
            );
          case a.IncrementalSnapshot:
            switch (t.data.source) {
              case o.Mutation:
                return (
                  t.data.adds.forEach((t) => {
                    (this.replaceIds(t, e, [`parentId`, `nextId`, `previousId`]),
                      this.replaceIdOnNode(t.node, e));
                    let n = this.crossOriginIframeRootIdMap.get(e);
                    n && this.patchRootIdOnNode(t.node, n);
                  }),
                  t.data.removes.forEach((t) => {
                    this.replaceIds(t, e, [`parentId`, `id`]);
                  }),
                  t.data.attributes.forEach((t) => {
                    this.replaceIds(t, e, [`id`]);
                  }),
                  t.data.texts.forEach((t) => {
                    this.replaceIds(t, e, [`id`]);
                  }),
                  t
                );
              case o.Drag:
              case o.TouchMove:
              case o.MouseMove:
                return (
                  t.data.positions.forEach((t) => {
                    this.replaceIds(t, e, [`id`]);
                  }),
                  t
                );
              case o.ViewportResize:
                return !1;
              case o.MediaInteraction:
              case o.MouseInteraction:
              case o.Scroll:
              case o.CanvasMutation:
              case o.Input:
                return (this.replaceIds(t.data, e, [`id`]), t);
              case o.StyleSheetRule:
              case o.StyleDeclaration:
                return (
                  this.replaceIds(t.data, e, [`id`]),
                  this.replaceStyleIds(t.data, e, [`styleId`]),
                  t
                );
              case o.Font:
                return t;
              case o.Selection:
                return (
                  t.data.ranges.forEach((t) => {
                    this.replaceIds(t, e, [`start`, `end`]);
                  }),
                  t
                );
              case o.AdoptedStyleSheet:
                return (
                  this.replaceIds(t.data, e, [`id`]),
                  this.replaceStyleIds(t.data, e, [`styleIds`]),
                  t.data.styles?.forEach((t) => {
                    this.replaceStyleIds(t, e, [`styleId`]);
                  }),
                  t
                );
            }
        }
        return !1;
      }
      replace(e, t, n, r) {
        for (let i of r)
          (Array.isArray(t[i]) || typeof t[i] == `number`) &&
            (t[i] = Array.isArray(t[i]) ? e.getIds(n, t[i]) : e.getId(n, t[i]));
        return t;
      }
      replaceIds(e, t, n) {
        return this.replace(this.crossOriginIframeMirror, e, t, n);
      }
      replaceStyleIds(e, t, n) {
        return this.replace(this.crossOriginIframeStyleMirror, e, t, n);
      }
      replaceIdOnNode(e, t) {
        (this.replaceIds(e, t, [`id`, `rootId`]),
          `childNodes` in e &&
            e.childNodes.forEach((e) => {
              this.replaceIdOnNode(e, t);
            }));
      }
      patchRootIdOnNode(e, t) {
        (e.type !== d.Document && !e.rootId && (e.rootId = t),
          `childNodes` in e &&
            e.childNodes.forEach((e) => {
              this.patchRootIdOnNode(e, t);
            }));
      }
    },
    an = class {
      constructor(e) {
        (i(this, `shadowDoms`, /* @__PURE__ */ new Map()),
          i(this, `mutationCb`, void 0),
          i(this, `scrollCb`, void 0),
          i(this, `bypassOptions`, void 0),
          i(this, `mirror`, void 0),
          i(this, `restoreHandlers`, []),
          (this.mutationCb = e.mutationCb),
          (this.scrollCb = e.scrollCb),
          (this.bypassOptions = e.bypassOptions),
          (this.mirror = e.mirror),
          this.init());
      }
      init() {
        (this.reset(), this.patchAttachShadow(Element, document));
      }
      addShadowRoot(e, t) {
        if (!F(e) || this.shadowDoms.has(e)) return;
        let n = [];
        this.shadowDoms.set(e, n);
        let r = It(
          {
            ...this.bypassOptions,
            doc: t,
            mutationCb: this.mutationCb,
            mirror: this.mirror,
            shadowDomManager: this,
          },
          e,
        );
        (n.push(r),
          n.push(
            zt({ ...this.bypassOptions, scrollCb: this.scrollCb, doc: e, mirror: this.mirror }),
          ),
          setTimeout(() => {
            this.shadowDoms.get(e) === n &&
              (e.adoptedStyleSheets &&
                e.adoptedStyleSheets.length > 0 &&
                this.bypassOptions.stylesheetManager.adoptStyleSheets(
                  e.adoptedStyleSheets,
                  this.mirror.getId(M.host(e)),
                ),
              n.push(
                Kt(
                  { mirror: this.mirror, stylesheetManager: this.bypassOptions.stylesheetManager },
                  e,
                ),
              ));
          }, 0));
      }
      removeShadowRootsIn(e) {
        if (this.shadowDoms.size === 0) return;
        let t = M.shadowRoot(e);
        (t && (this.shadowDoms.has(t) && this.removeShadowRoot(t), this.removeShadowRootsIn(t)),
          M.childNodes(e).forEach((e) => this.removeShadowRootsIn(e)));
      }
      removeShadowRoot(e) {
        let t = this.shadowDoms.get(e);
        (this.shadowDoms.delete(e), t?.forEach(on));
      }
      observeAttachShadow(e) {
        e.contentWindow &&
          e.contentDocument &&
          this.patchAttachShadow(e.contentWindow.Element, e.contentDocument);
      }
      patchAttachShadow(e, t) {
        let n = this;
        this.restoreHandlers.push(
          j(e.prototype, `attachShadow`, function (e) {
            return function (r) {
              let i = e.call(this, r),
                a = M.shadowRoot(this);
              return (a && Tt(this) && n.addShadowRoot(a, t), i);
            };
          }),
        );
      }
      reset() {
        (this.restoreHandlers.forEach(on), (this.restoreHandlers = []));
        let e = this.shadowDoms;
        ((this.shadowDoms = /* @__PURE__ */ new Map()), e.forEach((e) => e.forEach(on)));
      }
    };
  function on(e) {
    try {
      e();
    } catch {}
  }
  for (
    var Y = `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/`,
      sn = typeof Uint8Array > `u` ? [] : /* @__PURE__ */ new Uint8Array(256),
      cn = 0;
    cn < Y.length;
    cn++
  )
    sn[Y.charCodeAt(cn)] = cn;
  var ln = function (e) {
      var t = new Uint8Array(e),
        n,
        r = t.length,
        i = ``;
      for (n = 0; n < r; n += 3)
        ((i += Y[t[n] >> 2]),
          (i += Y[((t[n] & 3) << 4) | (t[n + 1] >> 4)]),
          (i += Y[((t[n + 1] & 15) << 2) | (t[n + 2] >> 6)]),
          (i += Y[t[n + 2] & 63]));
      return (
        r % 3 == 2
          ? (i = i.substring(0, i.length - 1) + `=`)
          : r % 3 == 1 && (i = i.substring(0, i.length - 2) + `==`),
        i
      );
    },
    un = /* @__PURE__ */ new Map();
  function dn(e, t) {
    let n = un.get(e);
    return (
      n || ((n = /* @__PURE__ */ new Map()), un.set(e, n)), n.has(t) || n.set(t, []), n.get(t)
    );
  }
  var fn = (e, t, n) => {
    if (!e || !(hn(e, t) || typeof e == `object`)) return;
    let r = dn(n, e.constructor.name),
      i = r.indexOf(e);
    return (i === -1 && ((i = r.length), r.push(e)), i);
  };
  function pn(e, t, n) {
    if (e instanceof Array) return e.map((e) => pn(e, t, n));
    if (e === null) return e;
    if (
      e instanceof Float32Array ||
      e instanceof Float64Array ||
      e instanceof Int32Array ||
      e instanceof Uint32Array ||
      e instanceof Uint8Array ||
      e instanceof Uint16Array ||
      e instanceof Int16Array ||
      e instanceof Int8Array ||
      e instanceof Uint8ClampedArray
    )
      return { rr_type: e.constructor.name, args: [Object.values(e)] };
    if (e instanceof ArrayBuffer) return { rr_type: e.constructor.name, base64: ln(e) };
    if (e instanceof DataView)
      return {
        rr_type: e.constructor.name,
        args: [pn(e.buffer, t, n), e.byteOffset, e.byteLength],
      };
    if (e instanceof HTMLImageElement) {
      let t = e.constructor.name,
        { src: n } = e;
      return { rr_type: t, src: n };
    }
    return e instanceof HTMLCanvasElement
      ? { rr_type: `HTMLImageElement`, src: e.toDataURL() }
      : e instanceof ImageData
        ? { rr_type: e.constructor.name, args: [pn(e.data, t, n), e.width, e.height] }
        : hn(e, t) || typeof e == `object`
          ? { rr_type: e.constructor.name, index: fn(e, t, n) }
          : e;
  }
  var mn = (e, t, n) => e.map((e) => pn(e, t, n)),
    hn = (e, t) =>
      !![
        `WebGLActiveInfo`,
        `WebGLBuffer`,
        `WebGLFramebuffer`,
        `WebGLProgram`,
        `WebGLRenderbuffer`,
        `WebGLShader`,
        `WebGLShaderPrecisionFormat`,
        `WebGLTexture`,
        `WebGLUniformLocation`,
        `WebGLVertexArrayObject`,
        `WebGLVertexArrayObjectOES`,
      ]
        .filter((e) => typeof t[e] == `function`)
        .find((n) => e instanceof t[n]);
  function gn(e, t, n, r) {
    let i = [],
      a = Object.getOwnPropertyNames(t.CanvasRenderingContext2D.prototype);
    for (let o of a)
      try {
        if (typeof t.CanvasRenderingContext2D.prototype[o] != `function`) continue;
        let a = j(t.CanvasRenderingContext2D.prototype, o, function (i) {
          return function (...a) {
            return (
              G(this.canvas, n, r, !0) ||
                setTimeout(() => {
                  let n = mn(a, t, this);
                  e(this.canvas, { type: l[`2D`], property: o, args: n });
                }, 0),
              i.apply(this, a)
            );
          };
        });
        i.push(a);
      } catch {
        let n = ct(t.CanvasRenderingContext2D.prototype, o, {
          set(t) {
            e(this.canvas, { type: l[`2D`], property: o, args: [t], setter: !0 });
          },
        });
        i.push(n);
      }
    return () => {
      i.forEach((e) => e());
    };
  }
  function _n(e) {
    return e === `experimental-webgl` ? `webgl` : e;
  }
  function vn(e, t, n, r) {
    let i = [];
    try {
      let a = j(e.HTMLCanvasElement.prototype, `getContext`, function (e) {
        return function (i, ...a) {
          if (!G(this, t, n, !0)) {
            let e = _n(i);
            if (
              (`__context` in this || (this.__context = e), r && [`webgl`, `webgl2`].includes(e))
            ) {
              if (a[0] && typeof a[0] == `object`) {
                let e = a[0];
                e.preserveDrawingBuffer || (e.preserveDrawingBuffer = !0);
              } else a.splice(0, 1, { preserveDrawingBuffer: !0 });
            }
          }
          return e.apply(this, [i, ...a]);
        };
      });
      i.push(a);
    } catch {
      console.error(`failed to patch HTMLCanvasElement.prototype.getContext`);
    }
    return () => {
      i.forEach((e) => e());
    };
  }
  function yn(e, t, n, r, i, a) {
    let o = [],
      s = Object.getOwnPropertyNames(e);
    for (let c of s)
      if (![`isContextLost`, `canvas`, `drawingBufferWidth`, `drawingBufferHeight`].includes(c))
        try {
          if (typeof e[c] != `function`) continue;
          let s = j(e, c, function (e) {
            return function (...o) {
              let s = e.apply(this, o);
              if ((fn(s, a, this), `tagName` in this.canvas && !G(this.canvas, r, i, !0))) {
                let e = mn(o, a, this),
                  r = { type: t, property: c, args: e };
                n(this.canvas, r);
              }
              return s;
            };
          });
          o.push(s);
        } catch {
          let r = ct(e, c, {
            set(e) {
              n(this.canvas, { type: t, property: c, args: [e], setter: !0 });
            },
          });
          o.push(r);
        }
    return o;
  }
  function bn(e, t, n, r) {
    let i = [];
    return (
      t.WebGLRenderingContext !== void 0 &&
        i.push(...yn(t.WebGLRenderingContext.prototype, l.WebGL, e, n, r, t)),
      t.WebGL2RenderingContext !== void 0 &&
        i.push(...yn(t.WebGL2RenderingContext.prototype, l.WebGL2, e, n, r, t)),
      () => {
        i.forEach((e) => e());
      }
    );
  }
  var xn = `(function() {
	// ../../node_modules/base64-arraybuffer/dist/base64-arraybuffer.es5.js
	var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
	var lookup = typeof Uint8Array === "undefined" ? [] : /* @__PURE__ */ new Uint8Array(256);
	for (var i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;
	var encode = function(arraybuffer) {
		var bytes = new Uint8Array(arraybuffer), i, len = bytes.length, base64 = "";
		for (i = 0; i < len; i += 3) {
			base64 += chars[bytes[i] >> 2];
			base64 += chars[(bytes[i] & 3) << 4 | bytes[i + 1] >> 4];
			base64 += chars[(bytes[i + 1] & 15) << 2 | bytes[i + 2] >> 6];
			base64 += chars[bytes[i + 2] & 63];
		}
		if (len % 3 === 2) base64 = base64.substring(0, base64.length - 1) + "=";
		else if (len % 3 === 1) base64 = base64.substring(0, base64.length - 2) + "==";
		return base64;
	};
	// ../rrweb/src/record/workers/image-bitmap-data-url-worker.ts
	const lastBlobMap = /* @__PURE__ */ new Map();
	const transparentBlobMap = /* @__PURE__ */ new Map();
	async function getTransparentBlobFor(width, height, dataURLOptions) {
		const id = \`\${width}-\${height}\`;
		if ("OffscreenCanvas" in globalThis) {
			if (transparentBlobMap.has(id)) return transparentBlobMap.get(id);
			const offscreen = new OffscreenCanvas(width, height);
			offscreen.getContext("2d");
			const base64 = encode(await (await offscreen.convertToBlob(dataURLOptions)).arrayBuffer());
			transparentBlobMap.set(id, base64);
			return base64;
		} else return "";
	}
	const worker = self;
	worker.onmessage = async function(e) {
		if ("OffscreenCanvas" in globalThis) {
			const { id, bitmap, width, height, dataURLOptions } = e.data;
			const transparentBase64 = getTransparentBlobFor(width, height, dataURLOptions);
			const offscreen = new OffscreenCanvas(width, height);
			offscreen.getContext("2d").drawImage(bitmap, 0, 0);
			bitmap.close();
			const blob = await offscreen.convertToBlob(dataURLOptions);
			const type = blob.type;
			const base64 = encode(await blob.arrayBuffer());
			if (!lastBlobMap.has(id) && await transparentBase64 === base64) {
				lastBlobMap.set(id, base64);
				return worker.postMessage({ id });
			}
			if (lastBlobMap.get(id) === base64) return worker.postMessage({ id });
			worker.postMessage({
				id,
				type,
				base64,
				width,
				height
			});
			lastBlobMap.set(id, base64);
		} else return worker.postMessage({ id: e.data.id });
	};
})();

//# sourceMappingURL=image-bitmap-data-url-worker-DVcMqE1_.js.map`,
    Sn =
      typeof self < `u` &&
      self.Blob &&
      new Blob([`(self.URL || self.webkitURL).revokeObjectURL(self.location.href);`, xn], {
        type: `text/javascript;charset=utf-8`,
      });
  function Cn(e) {
    let t;
    try {
      if (((t = Sn && (self.URL || self.webkitURL).createObjectURL(Sn)), !t)) throw ``;
      let n = new Worker(t, { name: e?.name });
      return (
        n.addEventListener(`error`, () => {
          (self.URL || self.webkitURL).revokeObjectURL(t);
        }),
        n
      );
    } catch {
      return new Worker(`data:text/javascript;charset=utf-8,` + encodeURIComponent(xn), {
        name: e?.name,
      });
    }
  }
  var wn = class {
      reset() {
        (this.pendingCanvasMutations.clear(), this.resetObservers && this.resetObservers());
      }
      freeze() {
        this.frozen = !0;
      }
      unfreeze() {
        this.frozen = !1;
      }
      lock() {
        this.locked = !0;
      }
      unlock() {
        this.locked = !1;
      }
      constructor(e) {
        (i(this, `pendingCanvasMutations`, /* @__PURE__ */ new Map()),
          i(this, `rafStamps`, { latestId: 0, invokeId: null }),
          i(this, `mirror`, void 0),
          i(this, `mutationCb`, void 0),
          i(this, `resetObservers`, void 0),
          i(this, `frozen`, !1),
          i(this, `locked`, !1),
          i(this, `processMutation`, (e, t) => {
            (((this.rafStamps.invokeId && this.rafStamps.latestId !== this.rafStamps.invokeId) ||
              !this.rafStamps.invokeId) &&
              (this.rafStamps.invokeId = this.rafStamps.latestId),
              this.pendingCanvasMutations.has(e) || this.pendingCanvasMutations.set(e, []),
              this.pendingCanvasMutations.get(e).push(t));
          }));
        let {
          sampling: t = `all`,
          win: n,
          blockClass: r,
          blockSelector: a,
          recordCanvas: o,
          dataURLOptions: s,
        } = e;
        ((this.mutationCb = e.mutationCb),
          (this.mirror = e.mirror),
          o && t === `all` && this.initCanvasMutationObserver(n, r, a),
          o &&
            typeof t == `number` &&
            this.initCanvasFPSObserver(t, n, r, a, { dataURLOptions: s }));
      }
      initCanvasFPSObserver(e, t, n, r, i) {
        let a = vn(t, n, r, !0),
          o = /* @__PURE__ */ new Map(),
          s = new Cn();
        s.onmessage = (e) => {
          let { id: t } = e.data;
          if ((o.set(t, !1), !(`base64` in e.data))) return;
          let { base64: n, type: r, width: i, height: a } = e.data;
          this.mutationCb({
            id: t,
            type: l[`2D`],
            commands: [
              { property: `clearRect`, args: [0, 0, i, a] },
              {
                property: `drawImage`,
                args: [
                  {
                    rr_type: `ImageBitmap`,
                    args: [
                      { rr_type: `Blob`, data: [{ rr_type: `ArrayBuffer`, base64: n }], type: r },
                    ],
                  },
                  0,
                  0,
                ],
              },
            ],
          });
        };
        let c = 1e3 / e,
          u = 0,
          d,
          f = () => {
            let e = [];
            return (
              t.document.querySelectorAll(`canvas`).forEach((t) => {
                G(t, n, r, !0) || e.push(t);
              }),
              e
            );
          },
          p = (e) => {
            ((u && e - u < c) ||
              ((u = e),
              f().forEach(async (e) => {
                let t = this.mirror.getId(e);
                if (o.get(t) || e.width === 0 || e.height === 0) return;
                if ((o.set(t, !0), [`webgl`, `webgl2`].includes(e.__context))) {
                  let t = e.getContext(e.__context);
                  t?.getContextAttributes()?.preserveDrawingBuffer === !1 &&
                    t.clear(t.COLOR_BUFFER_BIT);
                }
                let n = await createImageBitmap(e);
                s.postMessage(
                  {
                    id: t,
                    bitmap: n,
                    width: e.width,
                    height: e.height,
                    dataURLOptions: i.dataURLOptions,
                  },
                  [n],
                );
              })),
              (d = requestAnimationFrame(p)));
          };
        ((d = requestAnimationFrame(p)),
          (this.resetObservers = () => {
            (a(), cancelAnimationFrame(d));
          }));
      }
      initCanvasMutationObserver(e, t, n) {
        (this.startRAFTimestamping(), this.startPendingCanvasMutationFlusher());
        let r = vn(e, t, n, !1),
          i = gn(this.processMutation.bind(this), e, t, n),
          a = bn(this.processMutation.bind(this), e, t, n);
        this.resetObservers = () => {
          (r(), i(), a());
        };
      }
      startPendingCanvasMutationFlusher() {
        requestAnimationFrame(() => this.flushPendingCanvasMutations());
      }
      startRAFTimestamping() {
        let e = (t) => {
          ((this.rafStamps.latestId = t), requestAnimationFrame(e));
        };
        requestAnimationFrame(e);
      }
      flushPendingCanvasMutations() {
        (this.pendingCanvasMutations.forEach((e, t) => {
          let n = this.mirror.getId(t);
          this.flushPendingCanvasMutationFor(t, n);
        }),
          requestAnimationFrame(() => this.flushPendingCanvasMutations()));
      }
      flushPendingCanvasMutationFor(e, t) {
        if (this.frozen || this.locked) return;
        let n = this.pendingCanvasMutations.get(e);
        if (!n || t === -1) return;
        let r = n.map((e) => {
            let { type: t, ...n } = e;
            return n;
          }),
          { type: i } = n[0];
        (this.mutationCb({ id: t, type: i, commands: r }), this.pendingCanvasMutations.delete(e));
      }
    },
    Tn = class {
      constructor(e) {
        (i(this, `trackedLinkElements`, /* @__PURE__ */ new WeakSet()),
          i(this, `mutationCb`, void 0),
          i(this, `adoptedStyleSheetCb`, void 0),
          i(this, `styleMirror`, new xt()),
          (this.mutationCb = e.mutationCb),
          (this.adoptedStyleSheetCb = e.adoptedStyleSheetCb));
      }
      attachLinkElement(e, t) {
        (`_cssText` in t.attributes &&
          this.mutationCb({
            adds: [],
            removes: [],
            texts: [],
            attributes: [{ id: t.id, attributes: t.attributes }],
          }),
          this.trackLinkElement(e));
      }
      trackLinkElement(e) {
        this.trackedLinkElements.has(e) ||
          (this.trackedLinkElements.add(e), this.trackStylesheetInLinkElement(e));
      }
      adoptStyleSheets(e, t) {
        if (e.length === 0) return;
        let n = { id: t, styleIds: [] },
          r = [];
        for (let t of e) {
          let e;
          (this.styleMirror.has(t)
            ? (e = this.styleMirror.getId(t))
            : ((e = this.styleMirror.add(t)),
              r.push({
                styleId: e,
                rules: Array.from(t.rules || CSSRule, (e, n) => ({ rule: z(e, t.href), index: n })),
              })),
            n.styleIds.push(e));
        }
        (r.length > 0 && (n.styles = r), this.adoptedStyleSheetCb(n));
      }
      reset() {
        (this.styleMirror.reset(), (this.trackedLinkElements = /* @__PURE__ */ new WeakSet()));
      }
      trackStylesheetInLinkElement(e) {}
    },
    En = class {
      constructor() {
        (i(this, `nodeMap`, /* @__PURE__ */ new WeakMap()), i(this, `active`, !1));
      }
      inOtherBuffer(e, t) {
        let n = this.nodeMap.get(e);
        return n && Array.from(n).some((e) => e !== t);
      }
      add(e, t) {
        (this.active ||
          ((this.active = !0),
          requestAnimationFrame(() => {
            ((this.nodeMap = /* @__PURE__ */ new WeakMap()), (this.active = !1));
          })),
          this.nodeMap.set(e, (this.nodeMap.get(e) || /* @__PURE__ */ new Set()).add(t)));
      }
      destroy() {}
    },
    X,
    Dn,
    Z,
    On = !1;
  try {
    if (Array.from([1], (e) => e * 2)[0] !== 2) {
      let e = document.createElement(`iframe`);
      (document.body.appendChild(e),
        (Array.from = e.contentWindow?.Array.from || Array.from),
        document.body.removeChild(e));
    }
  } catch (e) {
    console.debug(`Unable to override Array.from`, e);
  }
  var Q = me();
  function $(e = {}) {
    let {
      emit: t,
      checkoutEveryNms: n,
      checkoutEveryNth: r,
      blockClass: i = `rr-block`,
      blockSelector: s = null,
      ignoreClass: c = `rr-ignore`,
      ignoreSelector: l = null,
      maskTextClass: u = `rr-mask`,
      maskTextSelector: d = null,
      inlineStylesheet: f = !0,
      maskAllInputs: p,
      maskInputOptions: m,
      slimDOMOptions: h,
      maskInputFn: g,
      maskTextFn: _,
      hooks: v,
      packFn: y,
      sampling: b = {},
      dataURLOptions: x = {},
      mousemoveWait: S,
      recordDOM: C = !0,
      recordCanvas: w = !1,
      recordCrossOriginIframes: ee = !1,
      recordAfter: T = e.recordAfter === `DOMContentLoaded` ? e.recordAfter : `load`,
      userTriggeredOnInput: E = !1,
      collectFonts: D = !1,
      inlineImages: O = !1,
      plugins: k,
      keepIframeSrcFn: A = () => !1,
      ignoreCSSAttributes: te = /* @__PURE__ */ new Set([]),
      errorHandler: ne,
    } = e;
    Nt(ne);
    let re = !ee || window.parent === window,
      ie = !1;
    if (!re)
      try {
        window.parent.document && (ie = !1);
      } catch {
        ie = !0;
      }
    if (re && !t) throw Error(`emit function is required`);
    if (!re && !ie) return () => {};
    (S !== void 0 && b.mousemove === void 0 && (b.mousemove = S), Q.reset());
    let ae =
        p === !0
          ? {
              color: !0,
              date: !0,
              'datetime-local': !0,
              email: !0,
              month: !0,
              number: !0,
              range: !0,
              search: !0,
              tel: !0,
              text: !0,
              time: !0,
              url: !0,
              week: !0,
              textarea: !0,
              select: !0,
              password: !0,
            }
          : m === void 0
            ? { password: !0 }
            : m,
      oe = nt(h);
    _t();
    let se,
      ce = 0,
      j = (e) => {
        for (let t of k || []) t.eventProcessor && (e = t.eventProcessor(e));
        return (y && !ie && (e = y(e)), e);
      };
    X = (e, i) => {
      let s = e;
      if (
        ((s.timestamp = le()),
        s.type !== a.FullSnapshot &&
          (s.type !== a.IncrementalSnapshot || s.data.source !== o.Mutation))
      ) {
        Z.unfreeze();
        for (let e of q)
          if (e.isFrozen()) e.unfreeze();
          else break;
      }
      if (re) t?.(j(s), i);
      else if (ie) {
        let e = { type: `rrweb`, event: j(s), origin: window.location.origin, isCheckout: i };
        window.parent.postMessage(e, `*`);
      }
      if (s.type === a.FullSnapshot) ((se = s), (ce = 0));
      else if (s.type === a.IncrementalSnapshot) {
        if (s.data.source === o.Mutation && s.data.isAttachIframe) return;
        ce++;
        let e = r && ce >= r,
          t = n && s.timestamp - se.timestamp > n;
        (e || t) && Dn(!0);
      }
    };
    let N = (e) => {
        X({ type: a.IncrementalSnapshot, data: { source: o.Mutation, ...e } });
      },
      P = (e) => X({ type: a.IncrementalSnapshot, data: { source: o.Scroll, ...e } }),
      F = (e) => X({ type: a.IncrementalSnapshot, data: { source: o.CanvasMutation, ...e } }),
      I = new Tn({
        mutationCb: N,
        adoptedStyleSheetCb: (e) =>
          X({ type: a.IncrementalSnapshot, data: { source: o.AdoptedStyleSheet, ...e } }),
      }),
      L = new rn({
        mirror: Q,
        mutationCb: N,
        stylesheetManager: I,
        recordCrossOriginIframes: ee,
        wrappedEmit: X,
      });
    for (let e of k || [])
      e.getMirror &&
        e.getMirror({
          nodeMirror: Q,
          crossOriginIframeMirror: L.crossOriginIframeMirror,
          crossOriginIframeStyleMirror: L.crossOriginIframeStyleMirror,
        });
    let R = new En();
    Z = new wn({
      recordCanvas: w,
      mutationCb: F,
      win: window,
      blockClass: i,
      blockSelector: s,
      mirror: Q,
      sampling: b.canvas,
      dataURLOptions: x,
    });
    let z = new an({
      mutationCb: N,
      scrollCb: P,
      bypassOptions: {
        blockClass: i,
        blockSelector: s,
        maskTextClass: u,
        maskTextSelector: d,
        inlineStylesheet: f,
        maskInputOptions: ae,
        dataURLOptions: x,
        maskTextFn: _,
        maskInputFn: g,
        recordCanvas: w,
        inlineImages: O,
        sampling: b,
        slimDOMOptions: oe,
        iframeManager: L,
        stylesheetManager: I,
        canvasManager: Z,
        keepIframeSrcFn: A,
        processedNodeManager: R,
      },
      mirror: Q,
    });
    Dn = (e = !1) => {
      if (!C) return;
      (X({ type: a.Meta, data: { href: window.location.href, width: dt(), height: ut() } }, e),
        I.reset(),
        z.init(),
        Z.lock(),
        q.forEach((e) => e.lock()));
      let t = at(document, {
        mirror: Q,
        blockClass: i,
        blockSelector: s,
        maskTextClass: u,
        maskTextSelector: d,
        inlineStylesheet: f,
        maskAllInputs: ae,
        maskTextFn: _,
        maskInputFn: g,
        slimDOM: oe,
        dataURLOptions: x,
        recordCanvas: w,
        inlineImages: O,
        onSerialize: (e) => {
          (vt(e, Q) && L.addIframe(e),
            yt(e, Q) && I.trackLinkElement(e),
            bt(e) && z.addShadowRoot(M.shadowRoot(e), document));
        },
        onIframeLoad: (e, t) => {
          (L.attachIframe(e, t), z.observeAttachShadow(e));
        },
        onStylesheetLoad: (e, t) => {
          I.attachLinkElement(e, t);
        },
        keepIframeSrcFn: A,
      });
      if (!t) return console.warn(`Failed to snapshot the document`);
      (X({ type: a.FullSnapshot, data: { node: t, initialOffset: lt(window) } }, e),
        Z.unlock(),
        q.forEach((e) => e.unlock()),
        document.adoptedStyleSheets &&
          document.adoptedStyleSheets.length > 0 &&
          I.adoptStyleSheets(document.adoptedStyleSheets, Q.getId(document)));
    };
    try {
      let e = [],
        t = (e) =>
          K($t)(
            {
              mutationCb: N,
              mousemoveCb: (e, t) =>
                X({ type: a.IncrementalSnapshot, data: { source: t, positions: e } }),
              mouseInteractionCb: (e) =>
                X({ type: a.IncrementalSnapshot, data: { source: o.MouseInteraction, ...e } }),
              scrollCb: P,
              viewportResizeCb: (e) =>
                X({ type: a.IncrementalSnapshot, data: { source: o.ViewportResize, ...e } }),
              inputCb: (e) => X({ type: a.IncrementalSnapshot, data: { source: o.Input, ...e } }),
              mediaInteractionCb: (e) =>
                X({ type: a.IncrementalSnapshot, data: { source: o.MediaInteraction, ...e } }),
              styleSheetRuleCb: (e) =>
                X({ type: a.IncrementalSnapshot, data: { source: o.StyleSheetRule, ...e } }),
              styleDeclarationCb: (e) =>
                X({ type: a.IncrementalSnapshot, data: { source: o.StyleDeclaration, ...e } }),
              canvasMutationCb: F,
              fontCb: (e) => X({ type: a.IncrementalSnapshot, data: { source: o.Font, ...e } }),
              selectionCb: (e) => {
                X({ type: a.IncrementalSnapshot, data: { source: o.Selection, ...e } });
              },
              customElementCb: (e) => {
                X({ type: a.IncrementalSnapshot, data: { source: o.CustomElement, ...e } });
              },
              blockClass: i,
              ignoreClass: c,
              ignoreSelector: l,
              maskTextClass: u,
              maskTextSelector: d,
              maskInputOptions: ae,
              inlineStylesheet: f,
              sampling: b,
              recordDOM: C,
              recordCanvas: w,
              inlineImages: O,
              userTriggeredOnInput: E,
              collectFonts: D,
              doc: e,
              maskInputFn: g,
              maskTextFn: _,
              keepIframeSrcFn: A,
              blockSelector: s,
              slimDOMOptions: oe,
              dataURLOptions: x,
              mirror: Q,
              iframeManager: L,
              stylesheetManager: I,
              shadowDomManager: z,
              processedNodeManager: R,
              canvasManager: Z,
              ignoreCSSAttributes: te,
              plugins:
                k
                  ?.filter((e) => e.observer)
                  ?.map((e) => ({
                    observer: e.observer,
                    options: e.options,
                    callback: (t) => X({ type: a.Plugin, data: { plugin: e.name, payload: t } }),
                  })) || [],
            },
            v,
          ),
        n = /* @__PURE__ */ new Map();
      (L.addLoadListener((e) => {
        try {
          let r = e.contentDocument;
          if (n.has(r)) return;
          n.set(r, t(r));
        } catch (e) {
          console.warn(e);
        }
      }),
        L.addUnloadListener((e) => {
          let t = n.get(e);
          t && (n.delete(e), t(), z.removeShadowRootsIn(e), Q.removeNodeFromMap(e));
        }));
      let r = () => {
        (Dn(), e.push(t(document)), (On = !0));
      };
      return (
        [`interactive`, `complete`].includes(document.readyState)
          ? r()
          : (e.push(
              U(`DOMContentLoaded`, () => {
                (X({ type: a.DomContentLoaded, data: {} }), T === `DOMContentLoaded` && r());
              }),
            ),
            e.push(
              U(
                `load`,
                () => {
                  (X({ type: a.Load, data: {} }), T === `load` && r());
                },
                window,
              ),
            )),
        () => {
          ([...e, ...n.values()].forEach((e) => {
            try {
              e();
            } catch (e) {
              String(e).toLowerCase().includes(`cross-origin`) || console.warn(e);
            }
          }),
            n.clear(),
            L.destroy(),
            R.destroy(),
            z.reset(),
            Z.reset(),
            (On = !1),
            Pt());
        }
      );
    } catch (e) {
      console.warn(e);
    }
  }
  (($.addCustomEvent = (e, t) => {
    if (!On) throw Error(`please add custom event after start recording`);
    X({ type: a.Custom, data: { tag: e, payload: t } });
  }),
    ($.addAnnotation = (e) => {
      if (!On) throw Error(`please add annotation after recording started`);
      X({ type: a.Annotation, data: e });
    }),
    ($.freezePage = () => {
      (Z.freeze(), q.forEach((e) => e.freeze()));
    }),
    ($.takeFullSnapshot = (e) => {
      if (!On) throw Error(`please take full snapshot after start recording`);
      Dn(e);
    }),
    ($.mirror = Q));
  function kn() {
    let e = globalThis.crypto;
    if (e && typeof e.randomUUID == `function`) return e.randomUUID();
    let t = /* @__PURE__ */ new Uint8Array(16);
    if (e && typeof e.getRandomValues == `function`) e.getRandomValues(t);
    else for (let e = 0; e < 16; e++) t[e] = Math.floor(Math.random() * 256);
    return Array.from(t, (e) => e.toString(16).padStart(2, `0`)).join(``);
  }
  async function An(e) {
    let t = new Blob([e]).stream().pipeThrough(new CompressionStream(`gzip`));
    return new Response(t).blob();
  }
  return (
    (e.startReplay = function (e, t = $) {
      let n = !1,
        r = [],
        i = 0,
        a = 0,
        o = null,
        s,
        c = [],
        l = !1,
        u = /* @__PURE__ */ new Set(),
        d = Date.now(),
        f,
        p = (e) => {
          s === void 0 &&
            (s = setTimeout(() => {
              ((s = void 0), _());
            }, e));
        },
        m = () => {
          !o || r.length === 0
            ? ((r = []), (i = 0))
            : (c.push({
                body: {
                  batch_id: kn(),
                  seq: e.nextSeq(o.session_id),
                  session_id: o.session_id,
                  anon_id: o.anon_id,
                  user_id: o.user_id,
                },
                events: r,
              }),
              (r = []),
              (i = 0));
        };
      async function h(t, n) {
        try {
          let r = JSON.stringify({ ...t.body, sent_at: Date.now(), events: t.events }),
            i = { 'content-type': `application/json`, 'x-project-key': e.key },
            a = r;
          if (r.length > 1024 && typeof CompressionStream < `u`)
            try {
              ((a = await An(r)), (i[`content-encoding`] = `gzip`));
            } catch {
              a = r;
            }
          let o = await globalThis.fetch(e.endpoint, {
            method: `POST`,
            headers: i,
            body: a,
            keepalive: n && r.length < 6e4,
            credentials: `omit`,
            mode: `cors`,
          });
          if (o.ok) return { kind: `ok` };
          if (o.status === 404 || o.status === 429 || o.status === 408 || o.status >= 500) {
            let e = Number(o.headers.get(`retry-after`));
            return { kind: `retry`, afterMs: Number.isFinite(e) ? e * 1e3 : 0 };
          }
          return (e.log(`replay chunk rejected with`, o.status), { kind: `drop` });
        } catch (t) {
          return (e.log(`replay send failed, will retry`, t), { kind: `retry`, afterMs: 0 });
        }
      }
      async function g(t) {
        if (!l) {
          l = !0;
          try {
            for (; c.length > 0;) {
              let r = c[0];
              u.has(r.body.session_id) || (await e.flushEvents(), u.add(r.body.session_id));
              let i = 0;
              for (;;) {
                let a = await h(r, t);
                if (a.kind !== `retry`) break;
                if (((i += 1), i >= 6 || n)) {
                  e.log(`giving up on a replay chunk`);
                  break;
                }
                let o = Math.max(a.afterMs, Math.min(3e4, 1e3 * 2 ** i));
                await new Promise((e) => setTimeout(e, o));
              }
              c.shift();
            }
          } finally {
            l = !1;
          }
        }
      }
      async function _(t = !1) {
        s !== void 0 && (clearTimeout(s), (s = void 0));
        let a = e.minDurationMs - (Date.now() - d);
        a > 0 && !n ? p(a) : a > 0 ? ((r = []), (i = 0)) : (m(), await g(t));
      }
      let v = () => {
          n || ((n = !0), f?.(), document.removeEventListener(`visibilitychange`, y), _(!0));
        },
        y = () => {
          document.visibilityState === `hidden` && _(!0);
        };
      return (
        (f =
          t({
            emit(s, c) {
              if (n) return;
              let l = e.context();
              if (!l) return;
              if (o && l.session_id !== o.session_id) {
                (m(), (o = l), (d = Date.now()), (a = 0), t.takeFullSnapshot?.(!0));
                return;
              }
              o = l;
              let f = JSON.stringify(s).length;
              ((a += f),
                a > e.maxBytes || Date.now() - d > e.maxSessionMinutes * 6e4
                  ? (e.log(`replay limit reached, recording stopped`), v())
                  : (r.push(s),
                    (i += f),
                    r.length >= 1e3 || i >= 5e5 ? _() : p(u.has(l.session_id) ? 5e3 : 1e3)));
            },
            checkoutEveryNms: 6e4,
            sampling: {
              mousemove: 50,
              scroll: 150,
              input: `last`,
              ...(e.canvas.enabled ? { canvas: e.canvas.fps } : {}),
            },
            maskAllInputs: e.privacy.maskAllInputs,
            maskInputOptions: { password: !0 },
            maskTextSelector: e.privacy.maskAllText
              ? `*`
              : [`[data-pt-mask], [autocomplete^="cc-"]`, ...e.privacy.maskSelectors].join(`, `),
            blockSelector: [
              `[data-pt-block]`,
              `html > :not(:defined), body > :not(:defined), iframe[src^="chrome-extension://"], iframe[src^="moz-extension://"], iframe[src^="safari-web-extension://"]`,
              `input[autocomplete^="cc-"]`,
              ...e.privacy.blockSelectors,
            ].join(`, `),
            recordCrossOriginIframes: !1,
            recordCanvas: e.canvas.enabled,
            dataURLOptions: { type: `image/webp`, quality: 0.6 },
          }) ?? void 0),
        document.addEventListener(`visibilitychange`, y),
        (u = /* @__PURE__ */ new Set()),
        { stop: v, flush: () => _(!1) }
      );
    }),
    e
  );
})({});
