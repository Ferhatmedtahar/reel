# Demo shop

A small Vite + React site to try every Replay feature by hand. It is not shipped in the Docker image.

## Run it

1. Start the Replay server (Docker or dev, see `docs/TESTING-LOCAL.md`) and create a project in the dashboard.
2. Create `apps/demo/.env.local` (gitignored):

   ```bash
   # Public key from Projects. Safe in the browser.
   VITE_REPLAY_KEY=pk_...
   # Where the Replay server runs.
   VITE_REPLAY_HOST=http://localhost:3000

   # Secret key for backend events. No VITE_ prefix: only the demo's Node process reads it,
   # it never reaches the browser. Leave it out to skip backend events.
   REPLAY_SECRET_KEY=sk_...

   # SDK switches (defaults shown).
   VITE_REPLAY_RECORD=true            # false turns session replay off
   VITE_REPLAY_SAMPLE_RATE=1          # 0 to 1, share of sessions recorded
   VITE_REPLAY_CONSOLE=error,warn,info,log   # console levels sent as logs, or false
   VITE_REPLAY_NETWORK=true           # record fetch/XHR calls
   VITE_REPLAY_DEBUG=true             # SDK logs to the console (DevTools level: Verbose)
   ```

3. `pnpm --filter @app/demo dev`, then open http://localhost:5174. Restart it after editing `.env.local`.

No `.env.local`? Open `/setup` and paste the public key, or open `/?key=pk_...&host=http://localhost:3000`.

## What each page tests

| Page     | Do this                                                                               | See it in the dashboard                                               |
| -------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Home     | Sign in, track an event, opt out / in                                                 | Users, session timeline                                               |
| Products | Open a few products                                                                   | Routes (`/products/:id` counted as one route)                         |
| Behavior | Click "Apply coupon" 3+ times fast; click "Download invoice"; open the dialog; scroll | Session flags (rage, dead click), Heatmaps for `/behavior`, Replay    |
| Checkout | Type in every field, press Pay                                                        | Replay: inputs masked, masked text, blocked card                      |
| Problems | Each error button, the 3 request buttons, the console buttons                         | Errors (browser and backend), session timeline with requests and logs |
| Setup    | Check the connection                                                                  | Shows which keys are in use and if backend events are on              |

The request buttons call fake backend routes in `vite.config.ts`. With `REPLAY_SECRET_KEY` set, each one reports its own
request, logs and (for the 500) a `DatabaseTimeoutError` to `POST /v1/server`, carrying the browser's trace id, so the
session shows both sides together. The terminal running the demo prints `[demo-backend] ... -> sent N event(s)` or why
it was rejected.

Close the tab (or wait 5 seconds) so the last events are sent, then open the dashboard.
