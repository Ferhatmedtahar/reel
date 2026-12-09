import * as analytics from '@app/web';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Route, Routes, useParams } from 'react-router';
import { saveConfig, type ConfigSource, type DemoConfig } from './config.ts';

const PRODUCTS = [
  { id: 1, name: 'Notebook', price: 12 },
  { id: 2, name: 'Pen set', price: 8 },
  { id: 42, name: 'Desk lamp', price: 35 },
];

type Connection = { config: DemoConfig; source: ConfigSource } | null;

function Card({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section style={{ background: '#f4f4f5', borderRadius: 8, padding: 16, marginBottom: 16 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 16 }}>{title}</h2>
      <p style={{ margin: '0 0 12px', color: '#52525b', fontSize: 14 }}>{hint}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {children}
      </div>
    </section>
  );
}

function useBackendStatus() {
  const [backend, setBackend] = useState<boolean | null>(null);
  useEffect(() => {
    fetch('/api/demo/status')
      .then((r) => r.json() as Promise<{ backend: boolean }>)
      .then((s) => setBackend(s.backend))
      .catch(() => setBackend(false));
  }, []);
  return backend;
}

function Setup({ connection }: { connection: Connection }) {
  const backend = useBackendStatus();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    saveConfig({ key: String(data.get('key')), host: String(data.get('host')) });
    location.reload();
  };
  return (
    <>
      <h1>Setup</h1>
      <Card
        title="Connection"
        hint="Best: put your keys in apps/demo/.env.local and restart the demo (see apps/demo/README.md)."
      >
        <div style={{ fontSize: 14, lineHeight: 1.7 }}>
          <div>Public key: {connection ? <code>{connection.config.key}</code> : 'not set'}</div>
          <div>Server: {connection ? <code>{connection.config.host}</code> : 'not set'}</div>
          <div>
            Read from:{' '}
            {connection?.source === 'env' ? '.env.local' : connection ? 'this page' : '-'}
          </div>
          <div>
            Backend events (secret key):{' '}
            {backend === null
              ? 'checking...'
              : backend
                ? 'on'
                : 'off, REPLAY_SECRET_KEY is not set'}
          </div>
        </div>
      </Card>
      {connection?.source === 'env' ? null : (
        <form onSubmit={submit} style={{ display: 'grid', gap: 8, maxWidth: 420 }}>
          <p>No .env.local? Paste the public key from the dashboard's Projects page.</p>
          <input name="key" placeholder="pk_..." defaultValue={connection?.config.key} required />
          <input
            name="host"
            defaultValue={connection?.config.host ?? 'http://localhost:3000'}
            required
          />
          <button type="submit">Save and reload</button>
        </form>
      )}
    </>
  );
}

function Home() {
  const [signedIn, setSignedIn] = useState(false);
  return (
    <>
      <h1>Demo shop</h1>
      <p>Every page you open is a pageview, and the whole visit is recorded as a replay.</p>
      <Card title="Users" hint="Shows up under Users, and the session gets this user.">
        <button
          onClick={() => {
            analytics.identify('demo-user-1', { plan: 'pro', email: 'demo-user-1@example.com' });
            setSignedIn(true);
          }}
        >
          Sign in as demo-user-1
        </button>
        <button
          onClick={() => {
            analytics.reset();
            setSignedIn(false);
          }}
        >
          Sign out
        </button>
        <span>{signedIn ? 'Signed in' : 'Anonymous'}</span>
      </Card>
      <Card
        title="Custom events"
        hint="Shows in the session timeline. Send now skips the 5 second wait."
      >
        <button onClick={() => analytics.track('newsletter_signup', { source: 'home' })}>
          Track newsletter_signup
        </button>
        <button onClick={() => void analytics.flush()}>Send now</button>
      </Card>
      <Card title="Consent" hint="Opt out stops all collection until Opt in.">
        <button onClick={() => analytics.optOut()}>Opt out</button>
        <button onClick={() => analytics.optIn()}>Opt in</button>
      </Card>
    </>
  );
}

function Problems() {
  return (
    <>
      <h1>Problems on purpose</h1>
      <Card
        title="Browser errors"
        hint="Each one becomes an issue under Errors, with the replay around it."
      >
        <button
          onClick={() => {
            // An uncaught error in a click handler: the browser reports it, the SDK captures it.
            const cart = undefined as unknown as { items: unknown[] };
            console.log(cart.items.length);
          }}
        >
          Throw a TypeError
        </button>
        <button onClick={() => void Promise.reject(new Error('Payment provider timed out'))}>
          Unhandled promise rejection
        </button>
        <button onClick={() => analytics.captureException(new Error('Coupon service unavailable'))}>
          captureException
        </button>
      </Card>
      <Card
        title="Requests and backend"
        hint="Browser requests show in the session. With REPLAY_SECRET_KEY set, the fake backend also reports its side, linked by trace id."
      >
        <button onClick={() => void fetch('/api/demo/ok')}>200 request</button>
        <button onClick={() => void fetch('/api/demo/slow')}>Slow request (1.8 s)</button>
        <button
          onClick={() =>
            void fetch('/api/demo/fail').then((r) => {
              if (!r.ok) throw new Error(`Checkout failed with ${r.status}`);
            })
          }
        >
          500 request, then an error
        </button>
      </Card>
      <Card
        title="Console"
        hint="Sent as logs (levels from VITE_REPLAY_CONSOLE), shown in the session timeline."
      >
        <button onClick={() => console.error('checkout: card declined', { code: 'card_declined' })}>
          console.error
        </button>
        <button onClick={() => console.warn('cart: stock is low for Desk lamp')}>
          console.warn
        </button>
        <button onClick={() => console.info('search: 3 results for "lamp"')}>console.info</button>
        <button onClick={() => console.log('contact me at someone@example.com')}>
          console.log with an email (scrubbed)
        </button>
      </Card>
    </>
  );
}

function Behavior() {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  return (
    <>
      <h1>Behavior and heatmaps</h1>
      <Card
        title="Rage click"
        hint="Click this 3+ times within a second. The session gets a rage click flag."
      >
        <button onClick={() => setCount((c) => c + 1)}>Apply coupon ({count})</button>
      </Card>
      <Card title="Dead click" hint="This button does nothing. One click marks a dead click.">
        <button type="button">Download invoice</button>
      </Card>
      <Card title="Replay" hint="Open and close the dialog, then watch it again in the replay.">
        <button onClick={() => setOpen(true)}>Open dialog</button>
      </Card>
      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            background: '#18181b',
            color: 'white',
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
          }}
        >
          <p style={{ marginTop: 0 }}>Free shipping on orders over $50.</p>
          <button onClick={() => setOpen(false)}>Close</button>
        </div>
      ) : null}
      <h2>Scroll down</h2>
      <p>Scroll depth and clicks on this page fill the heatmap for /behavior.</p>
      {Array.from({ length: 12 }, (_, i) => (
        <p
          key={i}
          style={{ background: i % 2 ? '#fafafa' : '#f4f4f5', padding: 24, borderRadius: 8 }}
        >
          Section {i + 1}.{' '}
          <button onClick={() => analytics.track('section_cta', { section: i + 1 })}>CTA</button>
        </p>
      ))}
    </>
  );
}

function Checkout() {
  const [done, setDone] = useState(false);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    analytics.track('checkout_submitted');
    setDone(true);
  };
  return (
    <>
      <h1>Checkout</h1>
      <p>
        Type here, then watch the replay: every input is masked, and the address card is blocked.
      </p>
      <form onSubmit={submit} style={{ display: 'grid', gap: 8, maxWidth: 420 }}>
        <input name="name" placeholder="Full name" autoComplete="off" />
        <input name="email" type="email" placeholder="Email" autoComplete="off" />
        <input name="card" placeholder="Card number" autoComplete="off" />
        <input name="password" type="password" placeholder="Password" autoComplete="off" />
        <button type="submit">Pay</button>
      </form>
      <p data-pt-mask>Masked text: Jane Doe, +1 555 0100</p>
      <div data-pt-block style={{ background: '#f4f4f5', padding: 16, borderRadius: 8 }}>
        Blocked: 221B Baker Street, London
      </div>
      {done ? <p role="status">Thanks, order placed.</p> : null}
    </>
  );
}

function Products() {
  return (
    <>
      <h1>Products</h1>
      <ul>
        {PRODUCTS.map((p) => (
          <li key={p.id}>
            <Link to={`/products/${p.id}`}>{p.name}</Link> (${p.price})
          </li>
        ))}
      </ul>
    </>
  );
}

function Product() {
  const { id } = useParams();
  const product = PRODUCTS.find((p) => String(p.id) === id);
  return (
    <>
      <h1>{product?.name ?? 'Unknown product'}</h1>
      <button onClick={() => analytics.track('add_to_cart', { productId: Number(id) })}>
        Add to cart
      </button>
    </>
  );
}

export function App({ connection }: { connection: Connection }) {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24, maxWidth: 720 }}>
      <nav style={{ display: 'flex', gap: 16, marginBottom: 24 }}>
        <Link to="/">Home</Link>
        <Link to="/products">Products</Link>
        <Link to="/behavior">Behavior</Link>
        <Link to="/checkout">Checkout</Link>
        <Link to="/problems">Problems</Link>
        <Link to="/setup">Setup</Link>
      </nav>
      {connection ? null : <p role="alert">Not connected yet. Open Setup.</p>}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/products" element={<Products />} />
        <Route path="/products/:id" element={<Product />} />
        <Route path="/behavior" element={<Behavior />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/problems" element={<Problems />} />
        <Route path="/setup" element={<Setup connection={connection} />} />
      </Routes>
    </main>
  );
}
