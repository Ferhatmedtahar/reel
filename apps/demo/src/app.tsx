import * as analytics from '@app/web';
import { useState, type FormEvent } from 'react';
import { Link, Route, Routes, useParams } from 'react-router';
import { loadConfig, saveConfig } from './config.ts';

const PRODUCTS = [
  { id: 1, name: 'Notebook', price: 12 },
  { id: 2, name: 'Pen set', price: 8 },
  { id: 42, name: 'Desk lamp', price: 35 },
];

function Setup() {
  const current = loadConfig();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    saveConfig({ key: String(data.get('key')), host: String(data.get('host')) });
    location.reload();
  };
  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 8, maxWidth: 420 }}>
      <h2>Connect the demo to your server</h2>
      <p>Create a project in the dashboard, then paste its public key here.</p>
      <input name="key" placeholder="pk_..." defaultValue={current?.key} required />
      <input name="host" defaultValue={current?.host ?? 'http://localhost:3000'} required />
      <button type="submit">Save and reload</button>
    </form>
  );
}

function Home() {
  const [signedIn, setSignedIn] = useState(false);
  return (
    <>
      <h1>Demo shop</h1>
      <p>Click around: every page you open is recorded as a pageview.</p>
      <p>
        <button
          onClick={() => {
            analytics.identify('demo-user-1', { plan: 'pro' });
            setSignedIn(true);
          }}
        >
          Sign in as demo-user-1
        </button>{' '}
        <button
          onClick={() => {
            analytics.reset();
            setSignedIn(false);
          }}
        >
          Sign out
        </button>{' '}
        <span>{signedIn ? 'Signed in' : 'Anonymous'}</span>
      </p>
      <p>
        <button onClick={() => analytics.track('newsletter_signup', { source: 'home' })}>
          Track a custom event
        </button>{' '}
        <button onClick={() => void analytics.flush()}>Send now</button>
      </p>
      <p>
        <button onClick={() => analytics.optOut()}>Opt out</button>{' '}
        <button onClick={() => analytics.optIn()}>Opt in</button>
      </p>
    </>
  );
}

function Problems() {
  return (
    <>
      <h1>Problems on purpose</h1>
      <p>Each button breaks something so you can see it in the dashboard under Errors.</p>
      <p>
        <button
          onClick={() => {
            // An uncaught error in a click handler: the browser reports it, the SDK captures it.
            const cart = undefined as unknown as { items: unknown[] };
            console.log(cart.items.length);
          }}
        >
          Throw an error
        </button>{' '}
        <button onClick={() => void Promise.reject(new Error('Payment provider timed out'))}>
          Unhandled promise rejection
        </button>
      </p>
      <p>
        <button onClick={() => void fetch('/api/demo/ok')}>Successful request</button>{' '}
        <button
          onClick={() =>
            void fetch('/api/demo/fail').then((r) => {
              if (!r.ok) throw new Error(`Checkout failed with ${r.status}`);
            })
          }
        >
          Failing request, then an error
        </button>
      </p>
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

export function App({ configured }: { configured: boolean }) {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24, maxWidth: 720 }}>
      <nav style={{ display: 'flex', gap: 16, marginBottom: 24 }}>
        <Link to="/">Home</Link>
        <Link to="/products">Products</Link>
        <Link to="/problems">Problems</Link>
        <Link to="/setup">Setup</Link>
      </nav>
      {configured ? null : <p role="alert">Not connected yet. Open Setup.</p>}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/products" element={<Products />} />
        <Route path="/products/:id" element={<Product />} />
        <Route path="/problems" element={<Problems />} />
        <Route path="/setup" element={<Setup />} />
      </Routes>
    </main>
  );
}
