var AppWeb = (function (e) {
  Object.defineProperty(e, Symbol.toStringTag, { value: `Module` });
  function t(e) {
    try {
      let t = new URL(e),
        n = [...new Set(t.searchParams.keys())].slice(0, 20),
        r = n.length ? `?${n.map(encodeURIComponent).join(`&`)}` : ``;
      return `${t.origin}${t.pathname}${r}`;
    } catch {
      return e.split(/[?#]/)[0]?.slice(0, 2048) ?? ``;
    }
  }
  function n() {
    let e = globalThis.crypto;
    if (e && typeof e.randomUUID == `function`) return e.randomUUID();
    let t = /* @__PURE__ */ new Uint8Array(16);
    if (e && typeof e.getRandomValues == `function`) e.getRandomValues(t);
    else for (let e = 0; e < 16; e++) t[e] = Math.floor(Math.random() * 256);
    return Array.from(t, (e) => e.toString(16).padStart(2, `0`)).join(``);
  }
  let r = 16384,
    i = /json|text\/|xml|x-www-form-urlencoded|graphql/i;
  function a(e) {
    let t = {};
    try {
      new Headers(e).forEach((e, n) => {
        t[n] = e;
      });
    } catch {}
    return t;
  }
  function o(e) {
    if (typeof e == `string`) return e;
    if (typeof URLSearchParams < `u` && e instanceof URLSearchParams) return String(e);
  }
  async function s(e) {
    let t = e.headers.get(`content-type`) ?? ``;
    if (!i.test(t) || /event-stream/i.test(t) || !e.body) return;
    let n = e.body.getReader(),
      a = new TextDecoder(),
      o = ``;
    try {
      for (; o.length < r;) {
        let { done: e, value: t } = await n.read();
        if (e) break;
        o += a.decode(t, { stream: !0 });
      }
    } finally {
      n.cancel().catch(() => void 0);
    }
    return o.slice(0, r);
  }
  let c = () => {},
    l = (e) => {
      let t = new Uint8Array(e);
      if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(t);
      else for (let n = 0; n < e; n++) t[n] = Math.floor(Math.random() * 256);
      return Array.from(t, (e) => e.toString(16).padStart(2, `0`)).join(``);
    },
    u = (e) => {
      if (typeof e == `string`) return e;
      try {
        return JSON.stringify(e) ?? String(e);
      } catch {
        return String(e);
      }
    };
  function d(e, t) {
    let n = globalThis.console;
    if (!n) return c;
    let r = !1,
      i = [];
    for (let a of e) {
      let e = n[a];
      if (typeof e != `function`) continue;
      let o = function (...n) {
        if (!r && n[0] !== `[app]`) {
          r = !0;
          try {
            t(a === `log` ? `info` : a, n.map(u).join(` `).slice(0, 1024));
          } catch {
          } finally {
            r = !1;
          }
        }
        return e.apply(this, n);
      };
      ((n[a] = o),
        i.push(() => {
          n[a] === o && (n[a] = e);
        }));
    }
    return () => i.forEach((e) => e());
  }
  function f(e, t) {
    let n = globalThis,
      r = (t) => {
        let n = t;
        if ((!n.message && !n.error) || (!n.error && n.message === `Script error.`)) return;
        let r = n.error;
        e({
          name: r?.name ?? `Error`,
          message: r?.message ?? n.message,
          stack: r?.stack ?? `at ${n.filename}:${n.lineno}:${n.colno}`,
          source: `window.onerror`,
        });
      },
      i = (t) => {
        let n = t.reason;
        n instanceof Error
          ? e({
              name: n.name,
              message: n.message,
              stack: n.stack ?? ``,
              source: `unhandledrejection`,
            })
          : e({
              name: `UnhandledRejection`,
              message: u(n),
              stack: ``,
              source: `unhandledrejection`,
            });
      };
    (n.addEventListener(`error`, r), n.addEventListener(`unhandledrejection`, i));
    let a = c;
    if (t && n.console) {
      let t = n.console.error,
        r = function (...n) {
          try {
            e({
              name: `ConsoleError`,
              message: n.map(u).join(` `),
              stack: /* @__PURE__ */ Error().stack ?? ``,
              source: `console`,
            });
          } catch {}
          return t.apply(this, n);
        };
      ((n.console.error = r),
        (a = () => {
          n.console.error === r && (n.console.error = t);
        }));
    }
    return () => {
      (n.removeEventListener(`error`, r), n.removeEventListener(`unhandledrejection`, i), a());
    };
  }
  let p = { headers: !1, request: !1, response: !1 };
  function m(e) {
    try {
      return e.capture?.() ?? p;
    } catch {
      return p;
    }
  }
  function h() {
    let e = l(16);
    return { requestId: n(), traceId: e, traceparent: `00-${e}-${l(8)}-01` };
  }
  function g(e) {
    let t = globalThis,
      n = [],
      c = (e) => {
        try {
          return new URL(e, t.location.href).href;
        } catch {
          return null;
        }
      };
    if (typeof t.fetch == `function`) {
      let r = t.fetch,
        i = function (n, i) {
          let l = null;
          try {
            l = c(typeof n == `string` || n instanceof URL ? String(n) : n.url);
          } catch {
            l = null;
          }
          if (!l || e.ignore(l)) return r.call(t, n, i);
          e.onStart?.();
          let u = i,
            d;
          try {
            if (e.propagate(l)) {
              d = h();
              let e = new Headers(
                i?.headers ?? (typeof Request < `u` && n instanceof Request ? n.headers : void 0),
              );
              (e.has(`x-request-id`) || e.set(`x-request-id`, d.requestId),
                e.has(`traceparent`) || e.set(`traceparent`, d.traceparent),
                (u = { ...i, headers: e }));
            }
          } catch {
            ((d = void 0), (u = i));
          }
          let f = (i?.method ?? (n instanceof Request ? n.method : `GET`)).toUpperCase(),
            p = performance.now(),
            g = m(e),
            _ = {};
          try {
            (g.headers &&
              (_.reqHeaders = a(
                u?.headers ?? (typeof Request < `u` && n instanceof Request ? n.headers : void 0),
              )),
              g.request && (_.reqBody = o(i?.body)));
          } catch {}
          let v = (t) => {
              try {
                e.onRequest({
                  method: f,
                  target: l,
                  status: t,
                  durationMs: Math.round(performance.now() - p),
                  requestId: d?.requestId,
                  traceId: d?.traceId,
                  detail: _,
                });
              } catch {}
            },
            y = r.call(t, n, u);
          return (
            y.then(
              async (e) => {
                try {
                  (g.headers && (_.resHeaders = a(e.headers)),
                    g.response && (_.resBody = await s(e.clone())));
                } catch {}
                v(e.status);
              },
              () => v(0),
            ),
            y
          );
        };
      ((t.fetch = i),
        n.push(() => {
          t.fetch === i && (t.fetch = r);
        }));
    }
    if (typeof t.XMLHttpRequest == `function`) {
      let a = t.XMLHttpRequest.prototype,
        { open: s, send: l, setRequestHeader: u } = a,
        d = /* @__PURE__ */ new WeakMap(),
        f = /* @__PURE__ */ new WeakMap();
      ((a.open = function (...e) {
        try {
          let t = c(String(e[1]));
          t && f.set(this, { method: String(e[0]).toUpperCase(), url: t });
        } catch {}
        return Reflect.apply(s, this, e);
      }),
        (a.setRequestHeader = function (e, t) {
          try {
            let n = d.get(this) ?? {};
            ((n[String(e)] = String(t)), d.set(this, n));
          } catch {}
          return Reflect.apply(u, this, [e, t]);
        }),
        (a.send = function (...t) {
          let n = f.get(this);
          if (n && !e.ignore(n.url)) {
            e.onStart?.();
            try {
              let a;
              e.propagate(n.url) &&
                ((a = h()),
                this.setRequestHeader(`x-request-id`, a.requestId),
                this.setRequestHeader(`traceparent`, a.traceparent));
              let s = performance.now(),
                c = m(e),
                l = {};
              (c.request && (l.reqBody = o(t[0])),
                c.headers && (l.reqHeaders = { ...d.get(this) }),
                this.addEventListener(`loadend`, () => {
                  try {
                    if (c.headers) {
                      l.resHeaders = {};
                      for (let e of this.getAllResponseHeaders().trim().split(/\r?\n/)) {
                        let t = e.indexOf(`:`);
                        t > 0 && (l.resHeaders[e.slice(0, t).trim()] = e.slice(t + 1).trim());
                      }
                    }
                    (c.response &&
                      (this.responseType === `` || this.responseType === `text`) &&
                      i.test(this.getResponseHeader(`content-type`) ?? ``) &&
                      (l.resBody = this.responseText.slice(0, r)),
                      e.onRequest({
                        method: n.method,
                        target: n.url,
                        status: this.status,
                        durationMs: Math.round(performance.now() - s),
                        requestId: a?.requestId,
                        traceId: a?.traceId,
                        detail: l,
                      }));
                  } catch {}
                }));
            } catch {}
          }
          return Reflect.apply(l, this, t);
        }),
        n.push(() => {
          ((a.open = s), (a.send = l), (a.setRequestHeader = u));
        }));
    }
    return () => {
      for (let e of n) e();
    };
  }
  function _(e) {
    let t = globalThis.history,
      n = globalThis.window,
      { pushState: r, replaceState: i } = t,
      a = (t) =>
        function (...n) {
          let r = t.apply(this, n);
          try {
            e();
          } catch {}
          return r;
        },
      o = a(r),
      s = a(i);
    ((t.pushState = o), (t.replaceState = s));
    let c = () => e();
    return (
      n.addEventListener(`popstate`, c),
      () => {
        (t.pushState === o && (t.pushState = r),
          t.replaceState === s && (t.replaceState = i),
          n.removeEventListener(`popstate`, c));
      }
    );
  }
  function v(e) {
    '@babel/helpers - typeof';
    return (
      (v =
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
      v(e)
    );
  }
  function y(e, t) {
    if (v(e) != `object` || !e) return e;
    var n;
    if (typeof Symbol < `u` && (n = e[Symbol.toPrimitive]) !== void 0) {
      var r = n.call(e, t || `default`);
      if (v(r) != `object`) return r;
      throw TypeError(`@@toPrimitive must return a primitive value.`);
    }
    return (t === `string` ? String : Number)(e);
  }
  function b(e) {
    var t = y(e, `string`);
    return v(t) == `symbol` ? t : t + ``;
  }
  function x(e, t, n) {
    return (
      (t = b(t)) in e
        ? Object.defineProperty(e, t, { value: n, enumerable: !0, configurable: !0, writable: !0 })
        : (e[t] = n),
      e
    );
  }
  let S = 5e3,
    C = `a[href], button, summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"]`,
    w = (e) => e.clientX + (globalThis.scrollX || 0),
    T = (e) => e.clientY + (globalThis.scrollY || 0),
    E = (e) => (e && e.nodeType === 1 ? e : null),
    D = /* @__PURE__ */ new WeakMap();
  function O(e) {
    let t = D.get(e);
    if (t) return t;
    let n = [],
      r = e;
    for (let e = 0; r && e < 5 && r.nodeType === 1; e++) {
      let e = r.tagName.toLowerCase();
      if (e === `html` || e === `body`) break;
      let t = e,
        i = r.id;
      if (i && /^[A-Za-z][\w-]{0,30}$/.test(i) && !/\d{4,}/.test(i)) {
        n.unshift(`${t}#${i}`);
        break;
      }
      let a = [...(r.classList ?? [])]
        .filter((e) => /^[A-Za-z][\w-]{0,30}$/.test(e) && !/\d{3,}/.test(e))
        .slice(0, 2);
      a.length && (t += `.${a.join(`.`)}`);
      let o = r.parentElement;
      if (o) {
        let e = [...o.children].filter((e) => e.tagName === r.tagName);
        e.length > 1 && (t += `:nth-of-type(${e.indexOf(r) + 1})`);
      }
      (n.unshift(t), (r = o));
    }
    let i = n.join(` > `).slice(0, 300) || e.tagName.toLowerCase();
    return (D.set(e, i), i);
  }
  function k(e, t, n) {
    if (!(n > 0) || e < 0 || t < 0) return null;
    let r = Math.min(49, Math.floor((e / n) * 50)),
      i = Math.floor(t / 50);
    return i < 2e3 ? [r, i] : null;
  }
  let ee = () => Math.max(document.documentElement?.scrollWidth ?? 0, globalThis.innerWidth || 0);
  function A(e, t, n) {
    let r = k(t, n, ee());
    if (!r) return;
    let i = `${r[0]}:${r[1]}`;
    (!e.has(i) && e.size >= 600) || e.set(i, (e.get(i) ?? 0) + 1);
  }
  function j(e) {
    return [...e]
      .map(([e, t]) => {
        let [n, r] = e.split(`:`).map(Number);
        return [n, r, t];
      })
      .sort((e, t) => t[2] - e[2])
      .slice(0, 150);
  }
  var te = class {
    constructor(e, t = Date.now) {
      ((this.on = e),
        (this.now = t),
        x(this, `recent`, []),
        x(this, `rageActive`, !1),
        x(this, `clicksSent`, 0),
        x(this, `pending`, /* @__PURE__ */ new Set()),
        x(this, `mutations`, 0),
        x(this, `observer`, void 0),
        x(this, `cleanups`, []),
        x(this, `s`, void 0),
        x(this, `pageStart`, 0),
        x(this, `lastActivity`, 0),
        x(this, `lastMove`, null),
        x(this, `lastVector`, null),
        x(this, `hover`, null),
        x(this, `dwell`, /* @__PURE__ */ new Map()),
        x(this, `formFocus`, !1),
        x(this, `formSubmit`, !1),
        x(this, `hiddenAt`, null),
        x(this, `clickCells`, /* @__PURE__ */ new Map()),
        x(this, `moveCells`, /* @__PURE__ */ new Map()),
        this.newPage());
    }
    start() {
      let e = document,
        t = globalThis,
        n = (t, n, r = e) => {
          let i = (e) => {
            try {
              n(e);
            } catch {}
          };
          (r.addEventListener(t, i, { capture: !0, passive: !0 }),
            this.cleanups.push(() => r.removeEventListener(t, i, { capture: !0 })));
        };
      (n(`click`, (e) => this.onClick(e)),
        n(`mousemove`, (e) => this.onMove(e)),
        n(`mouseover`, (e) => this.onHover(e)),
        n(`keydown`, () => this.activity()),
        n(`touchstart`, () => this.activity()),
        n(`scroll`, () => this.onScroll(), t),
        n(`focusin`, (e) => {
          e.target?.matches?.(
            `input:not([type="button"]):not([type="submit"]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea, select`,
          ) && (this.formFocus = !0);
        }),
        n(`submit`, () => {
          this.formSubmit = !0;
        }),
        n(`visibilitychange`, () => {
          e.visibilityState === `hidden`
            ? (this.hiddenAt = this.now())
            : this.hiddenAt !== null && ((this.lastActivity = this.now()), (this.hiddenAt = null));
        }),
        typeof MutationObserver == `function` &&
          e.documentElement &&
          ((this.observer = new MutationObserver((e) => {
            this.mutations += e.length;
          })),
          this.observer.observe(e.documentElement, {
            subtree: !0,
            childList: !0,
            attributes: !0,
            characterData: !0,
          })));
    }
    stop() {
      for (let e of this.cleanups.splice(0)) e();
      this.observer?.disconnect();
      for (let e of this.pending) clearTimeout(e);
      this.pending.clear();
    }
    noteNetwork() {
      this.mutations += 1;
    }
    newPage() {
      let e = this.now();
      ((this.pageStart = e),
        (this.lastActivity = e),
        (this.lastMove = null),
        (this.lastVector = null),
        (this.hover = null),
        (this.dwell = /* @__PURE__ */ new Map()),
        (this.formFocus = !1),
        (this.formSubmit = !1),
        (this.clicksSent = 0),
        (this.clickCells = /* @__PURE__ */ new Map()),
        (this.moveCells = /* @__PURE__ */ new Map()),
        (this.s = {
          clicks: 0,
          rage_clicks: 0,
          dead_clicks: 0,
          scroll_max_pct: 0,
          move_distance_px: 0,
          move_direction_changes: 0,
          idle_ms: 0,
          time_to_first_click_ms: null,
          hover_dwell: [],
          form_abandon: !1,
          long_idle_click: !1,
          click_cells: [],
          move_cells: [],
        }),
        this.onScroll());
    }
    summary() {
      let e = this.now();
      this.closeHover(e);
      let t = this.s.idle_ms,
        n = this.hiddenAt ?? e;
      n - this.lastActivity >= S && (t += n - this.lastActivity);
      let r = [...this.dwell]
        .map(([e, t]) => ({ selector: e, ms: Math.round(t) }))
        .sort((e, t) => t.ms - e.ms)
        .slice(0, 5);
      return {
        ...this.s,
        idle_ms: Math.round(t),
        hover_dwell: r,
        move_distance_px: Math.round(this.s.move_distance_px),
        form_abandon: this.formFocus && !this.formSubmit,
        click_cells: j(this.clickCells),
        move_cells: j(this.moveCells),
      };
    }
    activity() {
      let e = this.now(),
        t = e - this.lastActivity;
      (t >= S && this.hiddenAt === null && (this.s.idle_ms += t), (this.lastActivity = e));
    }
    onClick(e) {
      let t = this.now();
      (t - this.lastActivity >= 6e4 && this.hiddenAt === null && (this.s.long_idle_click = !0),
        this.activity());
      let n = E(e.target);
      if (!n) return;
      let r = Math.round(w(e)),
        i = Math.round(T(e)),
        a = { selector: O(n), x: r, y: i };
      ((this.s.clicks += 1),
        A(this.clickCells, r, i),
        this.s.time_to_first_click_ms === null &&
          (this.s.time_to_first_click_ms = t - this.pageStart),
        this.clicksSent < 200 && ((this.clicksSent += 1), this.on.click(a)),
        (this.recent = this.recent.filter((e) => t - e.ts <= 1e3)),
        this.recent.push({ ts: t, x: r, y: i }));
      let o = this.recent.slice(-3),
        s = o[0],
        c =
          o.length >= 3 &&
          t - s.ts <= 1e3 &&
          o.every((e) => Math.hypot(e.x - s.x, e.y - s.y) <= 30);
      (c && !this.rageActive
        ? ((this.rageActive = !0),
          (this.s.rage_clicks += 1),
          this.on.rageClick({ ...a, count: this.recent.length }))
        : !c && this.recent.length < 3 && (this.rageActive = !1),
        this.recent.length === 1 && (this.rageActive = !1),
        this.watchForDead(n, a));
    }
    watchForDead(e, t) {
      if (!e.closest(C)) return;
      let n = { mutations: this.mutations, href: globalThis.location?.href },
        r = setTimeout(() => {
          (this.pending.delete(r),
            this.mutations === n.mutations &&
              globalThis.location?.href === n.href &&
              ((this.s.dead_clicks += 1), this.on.deadClick(t)));
        }, 1e3);
      this.pending.add(r);
    }
    onMove(e) {
      let t = this.now();
      this.activity();
      let n = this.lastMove;
      if (n && t - n.ts < 50) return;
      let r = w(e),
        i = T(e);
      if (n) {
        let e = r - n.x,
          t = i - n.y,
          a = Math.hypot(e, t);
        if (a >= 4) {
          this.s.move_distance_px += a;
          let n = this.lastVector;
          (n && n.dx * e + n.dy * t < 0 && (this.s.move_direction_changes += 1),
            (this.lastVector = { dx: e, dy: t }));
        } else return;
      }
      ((this.lastMove = { x: r, y: i, ts: t }), A(this.moveCells, r, i));
    }
    onHover(e) {
      let t = this.now();
      this.closeHover(t);
      let n = E(e.target)?.closest(C) ?? null;
      this.hover = n ? { selector: O(n), since: t } : null;
    }
    closeHover(e) {
      if (!this.hover) return;
      let t = e - this.hover.since;
      (t >= 300 &&
        this.dwell.set(this.hover.selector, (this.dwell.get(this.hover.selector) ?? 0) + t),
        (this.hover = null));
    }
    onScroll() {
      let e = document.documentElement,
        t = Math.max(e.scrollHeight, document.body?.scrollHeight ?? 0);
      if (!t) return;
      let n = (globalThis.scrollY ?? e.scrollTop) + (globalThis.innerHeight || e.clientHeight),
        r = Math.min(100, Math.round((n / t) * 100));
      r > this.s.scroll_max_pct && (this.s.scroll_max_pct = r);
    }
  };
  let M = {
      recordSessions: !0,
      consoleLogs: { enabled: !0, levels: [`error`, `warn`] },
      canvas: { enabled: !1, fps: 4 },
      conditions: {
        sampleRate: 1,
        minDurationSeconds: 0,
        urlAllow: [],
        urlBlock: [],
        eventTriggers: [],
        maxSessionMinutes: 60,
      },
      privacy: { maskAllInputs: !0, maskAllText: !1, maskSelectors: [], blockSelectors: [] },
      network: { timings: !0, ignoreUrls: [], headers: !1, requestBody: !1, responseBody: !1 },
    },
    N = `_app_cfg`;
  function P(e) {
    let t = e && typeof e == `object` ? e : {},
      n = M;
    return {
      recordSessions: t.recordSessions ?? n.recordSessions,
      consoleLogs: { ...n.consoleLogs, ...t.consoleLogs },
      canvas: { ...n.canvas, ...t.canvas },
      conditions: { ...n.conditions, ...t.conditions },
      privacy: { ...n.privacy, ...t.privacy },
      network: { ...n.network, ...t.network },
    };
  }
  function ne(e) {
    try {
      let t = e.get(N);
      return P(t ? JSON.parse(t) : null);
    } catch {
      return M;
    }
  }
  async function re(e, t) {
    try {
      let n = new AbortController(),
        r = setTimeout(() => n.abort(), 2500);
      try {
        let r = await globalThis.fetch(
          `${e.replace(/\/+$/, ``)}/v1/config?key=${encodeURIComponent(t)}`,
          { credentials: `omit`, mode: `cors`, signal: n.signal },
        );
        return r.ok ? P(await r.json()) : null;
      } finally {
        clearTimeout(r);
      }
    } catch {
      return null;
    }
  }
  function F(e, t) {
    return e.some((e) => {
      if (!e.includes(`*`)) return t.includes(e);
      let n = e
        .split(`*`)
        .map((e) => e.replace(/[.+?^${}()|[\]\\]/g, `\\$&`))
        .join(`.*`);
      return new RegExp(n).test(t);
    });
  }
  let I = `_app_sid`;
  function L(e, t = Date.now) {
    let r = () => {
      try {
        let t = e.get(I);
        return t ? JSON.parse(t) : null;
      } catch {
        return null;
      }
    };
    return {
      touch() {
        let i = t(),
          a = r();
        return (
          !a || i - a.l > 18e5 || i - a.s > 864e5 ? (a = { id: n(), s: i, l: i }) : (a.l = i),
          e.set(I, JSON.stringify(a)),
          a.id
        );
      },
      peek() {
        let e = t(),
          n = r();
        return n && e - n.l <= 18e5 && e - n.s <= 864e5 ? n.id : null;
      },
      clear() {
        e.remove(I);
      },
    };
  }
  function R() {
    let e = /* @__PURE__ */ new Map(),
      t = null;
    try {
      let e = `_app_probe`;
      (globalThis.localStorage.setItem(e, `1`),
        globalThis.localStorage.removeItem(e),
        (t = globalThis.localStorage));
    } catch {
      t = null;
    }
    return {
      get(n) {
        try {
          return t ? t.getItem(n) : (e.get(n) ?? null);
        } catch {
          return e.get(n) ?? null;
        }
      },
      set(n, r) {
        e.set(n, r);
        try {
          t?.setItem(n, r);
        } catch {}
      },
      remove(n) {
        e.delete(n);
        try {
          t?.removeItem(n);
        } catch {}
      },
    };
  }
  let z = 6e4,
    ie = (e, t) =>
      e.session_id === t.session_id && e.anon_id === t.anon_id && e.user_id === t.user_id;
  async function ae(e) {
    let t = new Blob([e]).stream().pipeThrough(new CompressionStream(`gzip`));
    return new Response(t).blob();
  }
  var oe = class {
    constructor(e) {
      ((this.opts = e),
        x(this, `queue`, []),
        x(this, `pending`, null),
        x(this, `busy`, !1),
        x(this, `timer`, void 0),
        x(this, `dueAt`, 1 / 0),
        x(this, `stopped`, !1),
        x(this, `blockedUntil`, 0));
    }
    enqueue(e, t, n) {
      this.stopped ||
        (this.queue.length >= 1e3 && this.queue.shift(),
        this.queue.push({ ctx: t, event: e }),
        this.queue.length >= 50 ? this.schedule(0) : this.schedule(n ?? this.opts.flushIntervalMs));
    }
    async flush() {
      if (!(this.busy || this.stopped)) {
        this.busy = !0;
        try {
          for (; !this.stopped;) {
            let e = this.pending;
            if (!e) {
              let t = this.nextBatch();
              if (!t) break;
              e = this.pending = { batch: t, attempts: 0 };
            }
            let t = await this.post(e.batch);
            if (this.pending === e) {
              if (t.kind === `retry`) {
                if (((e.attempts += 1), e.attempts < 7)) {
                  let n = Math.min(6e4, 1e3 * 2 ** e.attempts),
                    r = Math.max(t.afterMs, n * (0.75 + Math.random() * 0.5));
                  ((this.blockedUntil = Date.now() + r), this.schedule(r));
                  return;
                }
                this.opts.log(`giving up on a batch after`, 7, `attempts`);
              }
              ((this.pending = null), (this.blockedUntil = 0));
            }
          }
        } finally {
          this.busy = !1;
        }
        this.queue.length > 0 && this.schedule(this.opts.flushIntervalMs);
      }
    }
    flushOnLeave() {
      if (this.stopped) return;
      let e = [];
      (this.pending && e.push(this.pending.batch), (this.pending = null));
      for (let t = this.nextBatch(); t; t = this.nextBatch()) e.push(t);
      for (let t of e) this.sendBeaconOrKeepalive(t);
    }
    clear() {
      ((this.queue = []),
        (this.pending = null),
        (this.blockedUntil = 0),
        clearTimeout(this.timer),
        (this.dueAt = 1 / 0));
    }
    stop() {
      ((this.stopped = !0), this.clear());
    }
    get size() {
      return this.queue.length + (this.pending ? this.pending.batch.events.length : 0);
    }
    schedule(e) {
      let t = Math.max(Date.now() + e, this.blockedUntil);
      t >= this.dueAt ||
        (clearTimeout(this.timer),
        (this.dueAt = t),
        (this.timer = setTimeout(() => {
          ((this.dueAt = 1 / 0), this.flush());
        }, t - Date.now())));
    }
    nextBatch() {
      let e = this.queue[0];
      if (!e) return null;
      let t = 0;
      for (; t < 50 && this.queue[t] && ie(this.queue[t].ctx, e.ctx);) t += 1;
      let r = this.queue.splice(0, t);
      return {
        batch_id: n(),
        sent_at: Date.now(),
        sdk: this.opts.sdk,
        ...e.ctx,
        viewport: this.opts.viewport(),
        events: r.map((e) => e.event),
      };
    }
    async post(e) {
      try {
        let t = JSON.stringify({ ...e, sent_at: Date.now() }),
          n = { 'content-type': `application/json`, 'x-project-key': this.opts.key },
          r = t;
        if (t.length > 1024 && typeof CompressionStream < `u`)
          try {
            ((r = await ae(t)), (n[`content-encoding`] = `gzip`));
          } catch {
            r = t;
          }
        let i = await globalThis.fetch(this.opts.endpoint, {
          method: `POST`,
          headers: n,
          body: r,
          keepalive: t.length < z,
          credentials: `omit`,
          mode: `cors`,
        });
        if (i.ok) return { kind: `ok` };
        if (i.status === 429 || i.status === 408 || i.status >= 500) {
          let e = Number(i.headers.get(`retry-after`));
          return { kind: `retry`, afterMs: Number.isFinite(e) ? e * 1e3 : 0 };
        }
        return (this.opts.log(`batch rejected with`, i.status), { kind: `drop` });
      } catch (e) {
        return (this.opts.log(`send failed, will retry`, e), { kind: `retry`, afterMs: 0 });
      }
    }
    sendBeaconOrKeepalive(e) {
      let t = JSON.stringify({ ...e, sent_at: Date.now() });
      try {
        let e = `${this.opts.endpoint}?key=${encodeURIComponent(this.opts.key)}`;
        if (
          typeof navigator < `u` &&
          typeof navigator.sendBeacon == `function` &&
          navigator.sendBeacon(e, new Blob([t], { type: `text/plain` }))
        )
          return;
      } catch {}
      t.length < z &&
        globalThis
          .fetch(this.opts.endpoint, {
            method: `POST`,
            headers: { 'content-type': `application/json`, 'x-project-key': this.opts.key },
            body: t,
            keepalive: !0,
            credentials: `omit`,
            mode: `cors`,
          })
          .catch(() => {});
    }
  };
  let B = `_app_anon`,
    V = `_app_uid`,
    H = `_app_optout`,
    U = `_app_rseq`,
    W = `_app_arm`,
    G = 4096,
    K = /auth|cookie|token|secret|key|session|pass/i;
  function q(e) {
    let t = {};
    for (let [n, r] of Object.entries(e).slice(0, 30))
      t[n.toLowerCase()] = K.test(n) ? `[redacted]` : String(r).slice(0, 200);
    return t;
  }
  let J = () => {
    let e = globalThis.navigator,
      t = globalThis;
    return e?.doNotTrack === `1` || t.doNotTrack === `1` || e?.msDoNotTrack === `1`;
  };
  function se(e) {
    let t = parseInt(e.replace(/-/g, ``).slice(0, 8), 16);
    return Number.isFinite(t) ? t / 4294967296 : 0;
  }
  var ce = class {
    constructor(e, t) {
      ((this.opts = e),
        (this.loadReplay = t),
        x(this, `store`, R()),
        x(this, `session`, L(this.store)),
        x(this, `transport`, void 0),
        x(this, `anonId`, void 0),
        x(this, `userId`, void 0),
        x(this, `active`, void 0),
        x(this, `stopNavigation`, null),
        x(this, `lastUrl`, ``),
        x(this, `pageHref`, ``),
        x(this, `pageStart`, 0),
        x(this, `leaveSent`, !1),
        x(this, `firstEventSent`, !1),
        x(this, `errorBudget`, { windowStart: 0, used: 0 }),
        x(this, `logBudget`, { windowStart: 0, used: 0 }),
        x(this, `lastFailedRequest`, null),
        x(this, `cleanups`, []),
        x(this, `interactions`, null),
        x(this, `replay`, null),
        x(this, `replayStarting`, !1),
        x(this, `remote`, void 0),
        x(this, `remoteLoaded`, !1));
      let n = e.respectDoNotTrack ?? !0;
      ((this.active = !(n && J()) && this.store.get(H) !== `1`),
        (this.remote = ne(this.store)),
        (this.anonId = this.store.get(B) ?? ``),
        (this.userId = this.store.get(V)),
        (this.transport = new oe({
          endpoint: `${e.host.replace(/\/+$/, ``)}/v1/e`,
          key: e.key,
          flushIntervalMs: e.flushIntervalMs ?? 5e3,
          sdk: { name: `@app/web`, version: `0.0.0` },
          viewport: () =>
            globalThis.innerWidth
              ? { w: Math.round(globalThis.innerWidth), h: Math.round(globalThis.innerHeight) }
              : void 0,
          log: (...e) => this.log(...e),
        })));
    }
    start() {
      if (!this.active) {
        this.log(`inactive (Do Not Track or opted out)`);
        return;
      }
      (this.ensureAnon(), (this.stopNavigation = _(() => this.onNavigate())));
      let e = () => {
          document.visibilityState === `hidden` ? this.leave(!0) : (this.leaveSent = !1);
        },
        t = () => this.leave(!0);
      (document.addEventListener(`visibilitychange`, e),
        globalThis.addEventListener(`pagehide`, t),
        this.cleanups.push(
          () => document.removeEventListener(`visibilitychange`, e),
          () => globalThis.removeEventListener(`pagehide`, t),
        ),
        (this.opts.errors ?? !0) &&
          this.cleanups.push(f((e) => this.onError(e), this.opts.captureConsole ?? !1)));
      let n = this.remote.consoleLogs,
        r = !n.enabled || this.opts.console === !1 ? [] : (this.opts.console ?? n.levels);
      if (
        (r.length > 0 && this.cleanups.push(d(r, (e, t) => this.onConsole(e, t))),
        (this.opts.behavior ?? !0) &&
          ((this.interactions = new te({
            click: (e) => this.active && this.add(`click`, { ...e }),
            rageClick: (e) => this.active && this.add(`rage_click`, { ...e }),
            deadClick: (e) => this.active && this.add(`dead_click`, { ...e }),
          })),
          this.interactions.start(),
          this.cleanups.push(() => this.interactions?.stop())),
        this.opts.network ?? !0)
      ) {
        let e = `${this.opts.host.replace(/\/+$/, ``)}/v1/`,
          t = this.opts.tracePropagationTargets ?? [globalThis.location.origin];
        this.cleanups.push(
          g({
            ignore: (t) => t.startsWith(e),
            propagate: (e) => t.some((t) => (typeof t == `string` ? e.startsWith(t) : t.test(e))),
            onRequest: (e) => this.onRequest(e),
            capture: () => ({
              headers: this.remote.network.headers,
              request: this.remote.network.requestBody,
              response: this.remote.network.responseBody,
            }),
            onStart: () => this.interactions?.noteNetwork(),
          }),
        );
      }
      (this.pageview(!0), this.loadRemote());
    }
    stop() {
      (this.replay?.stop(),
        (this.replay = null),
        this.stopNavigation?.(),
        (this.stopNavigation = null));
      for (let e of this.cleanups.splice(0)) e();
      this.transport.stop();
    }
    identify(e, t) {
      this.active &&
        e &&
        ((this.userId = String(e).slice(0, 256)),
        this.store.set(V, this.userId),
        this.add(`identify`, { userId: this.userId, ...(t ? { traits: t } : {}) }));
    }
    track(e, t) {
      if (!this.active || !e) return;
      this.add(`custom`, { name: String(e).slice(0, 200), ...(t ? { props: t } : {}) });
      let n = this.session.peek();
      n &&
        this.remote.conditions.eventTriggers.includes(e) &&
        (this.store.set(W, n), this.syncReplay());
    }
    captureException(e, t) {
      if (!this.active) return;
      let n = e instanceof Error ? e : Error(String(e));
      this.recordError(
        { name: n.name, message: n.message, stack: n.stack ?? ``, source: `manual` },
        t,
      );
    }
    reset() {
      ((this.userId = null),
        this.store.remove(V),
        this.store.remove(B),
        this.session.clear(),
        (this.anonId = ``),
        this.active && this.ensureAnon());
    }
    optOut() {
      (this.store.set(H, `1`),
        this.store.remove(B),
        this.store.remove(V),
        this.session.clear(),
        (this.anonId = ``),
        (this.userId = null),
        (this.active = !1),
        this.replay?.stop(),
        (this.replay = null),
        this.transport.clear());
    }
    optIn() {
      this.store.remove(H);
      let e = this.active;
      ((this.active = !((this.opts.respectDoNotTrack ?? !0) && J())),
        this.active &&
          !e &&
          (this.ensureAnon(),
          this.stopNavigation ? (this.pageview(!0), this.syncReplay()) : this.start()));
    }
    flush() {
      return this.transport.flush();
    }
    async loadRemote() {
      let e = await re(this.opts.host, this.opts.key);
      (e && ((this.remote = e), this.store.set(N, JSON.stringify(e))),
        (this.remoteLoaded = !0),
        this.syncReplay());
    }
    replayWanted() {
      let e = this.opts.replay,
        t = this.remote.conditions;
      if (e === !1 || !this.remote.recordSessions) return !1;
      let n = globalThis.location.href.split(`#`)[0] ?? ``;
      if (F(t.urlBlock, n)) return !1;
      let r = this.session.peek(),
        i = Math.min(1, Math.max(0, Math.min(e?.sampleRate ?? 1, t.sampleRate)));
      return !r || se(r) >= i
        ? !1
        : (t.urlAllow.length === 0 && t.eventTriggers.length === 0) || this.store.get(W) === r
          ? !0
          : F(t.urlAllow, n)
            ? (this.store.set(W, r), !0)
            : !1;
    }
    syncReplay() {
      if (!this.remoteLoaded || !this.active) return;
      let e = this.replayWanted();
      e && !this.replay
        ? this.startReplay()
        : !e && this.replay && (this.replay.stop(), (this.replay = null));
    }
    startReplay() {
      let e = this.opts.replay;
      if (
        e === !1 ||
        !this.loadReplay ||
        this.replay ||
        this.replayStarting ||
        !this.active ||
        typeof MutationObserver > `u`
      )
        return;
      this.replayStarting = !0;
      let t = `${this.opts.host.replace(/\/+$/, ``)}/v1/r`;
      this.loadReplay()
        .then((n) => {
          this.active &&
            (this.replay = n.startReplay({
              endpoint: t,
              key: this.opts.key,
              context: () => {
                let e = this.session.peek();
                return e ? { session_id: e, anon_id: this.anonId, user_id: this.userId } : null;
              },
              flushEvents: () => this.transport.flush(),
              nextSeq: (e) => this.nextReplaySeq(e),
              maxSessionMinutes: Math.min(
                e?.maxSessionMinutes ?? 60,
                this.remote.conditions.maxSessionMinutes,
              ),
              minDurationMs: this.remote.conditions.minDurationSeconds * 1e3,
              canvas: this.remote.canvas,
              privacy: this.remote.privacy,
              maxBytes: e?.maxBytes ?? 0xa00000,
              log: (...e) => this.log(...e),
            }));
        })
        .catch((e) => this.log(`replay unavailable`, e))
        .finally(() => {
          this.replayStarting = !1;
        });
    }
    nextReplaySeq(e) {
      let t = this.store.get(U),
        [n, r] = t ? t.split(`|`) : [],
        i = (n === e && Number(r)) || 0;
      return (this.store.set(U, `${e}|${i + 1}`), i);
    }
    onConsole(e, t) {
      if (!this.active) return;
      let n = Date.now();
      (n - this.logBudget.windowStart > 6e4 && (this.logBudget = { windowStart: n, used: 0 }),
        this.logBudget.used >= 60 ||
          ((this.logBudget.used += 1), this.add(`log`, { level: e, message: t })));
    }
    onError(e) {
      this.active && this.recordError(e);
    }
    recordError(e, t) {
      let n = Date.now();
      if (
        (n - this.errorBudget.windowStart > 6e4 && (this.errorBudget = { windowStart: n, used: 0 }),
        this.errorBudget.used >= 20)
      )
        return;
      this.errorBudget.used += 1;
      let r = this.lastFailedRequest;
      this.add(`error`, {
        name: e.name.slice(0, 100),
        message: e.message.slice(0, 1e3),
        stack: e.stack.slice(0, 4e3),
        source: e.source,
        ...(r && n - r.at < 2e3 ? { request_id: r.id } : {}),
        ...(t ? { extra: t } : {}),
      });
    }
    onRequest(e) {
      if (!this.active) return;
      let n = this.remote.network;
      n.timings &&
        !F(n.ignoreUrls, e.target) &&
        ((e.status === 0 || e.status >= 400) &&
          e.requestId &&
          (this.lastFailedRequest = { id: e.requestId, at: Date.now() }),
        this.add(`request`, {
          method: e.method,
          target: t(e.target),
          status: e.status,
          duration_ms: e.durationMs,
          ...(e.requestId ? { request_id: e.requestId } : {}),
          ...(e.traceId ? { trace_id: e.traceId } : {}),
          ...this.detailProps(e, n),
        }));
    }
    detailProps(e, t) {
      let n = e.detail;
      if (!n) return {};
      let r = {};
      return (
        t.headers && n.reqHeaders && (r.req_headers = q(n.reqHeaders)),
        t.headers && n.resHeaders && (r.res_headers = q(n.resHeaders)),
        t.requestBody && n.reqBody && (r.req_body = n.reqBody.slice(0, G)),
        t.responseBody && n.resBody && (r.res_body = n.resBody.slice(0, G)),
        r
      );
    }
    ensureAnon() {
      this.anonId || ((this.anonId = n()), this.store.set(B, this.anonId));
    }
    context() {
      return (
        this.ensureAnon(),
        { session_id: this.session.touch(), anon_id: this.anonId, user_id: this.userId }
      );
    }
    add(e, r, i) {
      try {
        let a = e === `interaction_summary` ? 16384 : e === `request` ? 32768 : 8192;
        JSON.stringify(r).length > a && (this.log(`props too large, dropped for`, e), (r = {}));
        let o = i ?? t(globalThis.location.href),
          s = { id: n(), type: e, ts: Date.now(), url: o, props: r };
        if (this.opts.routeResolver)
          try {
            s.route = this.opts.routeResolver(o).slice(0, 512);
          } catch {}
        let c = !this.firstEventSent;
        ((this.firstEventSent = !0),
          this.transport.enqueue(s, this.context(), c ? 1e3 : void 0),
          this.log(`queued`, e));
      } catch (e) {
        this.log(`could not queue event`, e);
      }
    }
    currentPath() {
      let e = globalThis.location;
      return `${e.pathname}${e.search}`;
    }
    onNavigate() {
      this.active &&
        this.currentPath() !== this.lastUrl &&
        (this.leave(!1), this.pageview(!1), this.syncReplay());
    }
    pageview(e) {
      ((this.lastUrl = this.currentPath()),
        (this.pageHref = t(globalThis.location.href)),
        (this.pageStart = Date.now()),
        (this.leaveSent = !1),
        this.interactions?.newPage());
      let n = {};
      (e && document.referrer && (n.referrer = t(document.referrer)), this.add(`pageview`, n));
    }
    leave(e) {
      this.active &&
        (!this.leaveSent &&
          this.pageStart &&
          ((this.leaveSent = !0),
          this.add(
            `interaction_summary`,
            { time_on_page_ms: Date.now() - this.pageStart, ...this.interactions?.summary() },
            this.pageHref,
          )),
        e && this.transport.flushOnLeave());
    }
    log(...e) {
      this.opts.debug && console.debug(`[app]`, ...e);
    }
  };
  let Y = null,
    X = !1,
    Z;
  function le(e) {
    Z = e;
  }
  function Q(e) {
    return (...t) => {
      try {
        e(...t);
      } catch (e) {
        X && console.debug(`[app]`, `error inside the SDK`, e);
      }
    };
  }
  let $ = Q((e) => {
      ((X = !!e.debug),
        !Y && typeof window < `u` && e.key && e.host && ((Y = new ce(e, Z)), Y.start()));
    }),
    ue = Q((e, t) => Y?.identify(e, t)),
    de = Q((e, t) => Y?.track(e, t)),
    fe = Q((e, t) => Y?.captureException(e, t)),
    pe = Q(() => Y?.reset()),
    me = Q(() => Y?.optOut()),
    he = Q(() => Y?.optIn()),
    ge = () => Y?.flush().catch(() => {}) ?? Promise.resolve();
  try {
    let e = document.currentScript,
      t = e?.dataset.key;
    if (e && t) {
      let n = e.dataset.host ?? new URL(e.src).origin;
      le(
        () =>
          new Promise((e, t) => {
            let r = document.createElement(`script`);
            ((r.src = `${n.replace(/\/+$/, ``)}/sdk-replay.js`),
              (r.async = !0),
              (r.onload = () => {
                let n = globalThis.AppWebReplay;
                n ? e(n) : t(/* @__PURE__ */ Error(`replay script did not load`));
              }),
              (r.onerror = () => t(/* @__PURE__ */ Error(`replay script failed to load`))),
              document.head.appendChild(r));
          }),
      );
      let r = Number(e.dataset.replaySample);
      $({
        key: t,
        host: n,
        debug: e.dataset.debug === `true`,
        replay:
          e.dataset.replay === `false`
            ? !1
            : Number.isFinite(r) && e.dataset.replaySample
              ? { sampleRate: r }
              : {},
      });
    }
  } catch {}
  return (
    (e.captureException = fe),
    (e.flush = ge),
    (e.identify = ue),
    (e.init = $),
    (e.optIn = he),
    (e.optOut = me),
    (e.reset = pe),
    (e.track = de),
    e
  );
})({});
