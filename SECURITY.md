# Security policy

Reel records what visitors do on websites, so we take security and privacy seriously. Thank you for helping keep it
safe.

## Supported versions

Reel is in an early stage and has no stable release yet. Security fixes go to the latest commit on `main`. Please
check that the problem still exists there before you report it.

| Version                 | Supported |
| ----------------------- | --------- |
| `main` (latest)         | Yes       |
| Older commits and forks | No        |

## Report a vulnerability

**Please do not open a public issue, pull request or discussion for a security problem.**

Use GitHub's private reporting instead:

1. Go to the [Security tab](https://github.com/Ferhatmedtahar/session-replay/security/advisories/new) of the
   repository and choose **Report a vulnerability**.
2. Describe the problem, the steps to reproduce it, and what an attacker could do with it. A short proof of concept
   helps a lot.

What happens next:

- We aim to acknowledge your report within **7 days**.
- We will tell you whether we can reproduce it, and keep you updated while we work on a fix.
- When a fix is released, we publish an advisory and credit you if you want to be named.

This is a small project run by volunteers, so these times are goals, not guarantees. Please give us a reasonable
amount of time to fix the problem before you share it publicly.

## What is in scope

Examples of problems we want to hear about:

- Stored or reflected scripts (XSS) in the dashboard or the replay player.
- Bypassing login, project keys or the scope of an MCP token, or reading another project's data.
- Sensitive data being recorded or stored that should have been masked: passwords, card fields, credentials in
  headers or bodies.
- Injection (SQL, command, header) and server-side request forgery.
- Weaknesses in the setup command (`/setup.js`) or the browser SDK that could harm a site that installs them.
- Secrets leaking into logs, metrics or exported telemetry.

Out of scope:

- Problems that need a configuration you chose on purpose, such as running without HTTPS or leaving the placeholder
  password from `docker/compose.yml` in place.
- Denial of service by sending a very large amount of traffic.
- Reports from automated scanners with no demonstrated impact.
- Social engineering, and attacks on the physical security of your own server.

## Testing rules

Please test only against **your own** installation of Reel. Do not test against someone else's server, and do not
read, change or delete data that is not yours. If you find a way to see other people's data, stop and report it.

We will not take legal action against research that follows these rules and is reported in good faith.

## Running Reel safely

If you self-host Reel, these steps matter most:

- Change `ADMIN_PASSWORD` and `SESSION_SECRET` from the placeholders, and keep them out of Git.
- Serve it over **HTTPS** and set `PUBLIC_URL` to the real address.
- Set `TRUST_PROXY=true` only when Reel runs behind your own reverse proxy.
- Use the public key (`pk_...`) in the browser. Keep the secret key (`sk_...`) on your backend. If a secret key was
  ever shown in a chat, a screenshot or a commit, rotate it.
- Protect `/metrics` with a long `METRICS_TOKEN`, or leave it unset to keep the endpoint off.
- Keep the data volume backed up, and keep the server updated.
- Only turn on network header and body capture for a project when you need it. It is off by default.
