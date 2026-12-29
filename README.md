<div align="center">
  <img src="assets/preview.png" alt="Postern" />
</div>

# Postern

Open-source, self-hosted team mail on your own domain. People log in, read threads, reply, and get push notifications on phone and desktop when mail arrives. Owners manage users and groups. Email is sent and received through [Resend](https://resend.com).

> Status: early MVP.

## Features

- Email/password login with argon2id hashing and server-side sessions, plus per-user **passkeys** (Face ID, Touch ID, security keys) that can be added or removed in Settings → Profile.
- Personal mailboxes and shared **group** mailboxes.
- Threaded inbox with safe HTML rendering.
- Inbox sorting.
- Compose, reply, reply-all and forward.
- Tiptap rich-text composer
- Drafts, Archived & Trash
- Scheduled sending
- Signatures
- Labels
- Contacts
- **AI (optional)**: connect any OpenAI-compatible provider with an API URL. Powers:
  - draft refinement in the composer, with **Use suggestion / Discard** so the original draft is never changed until you accept;
  - inbox sorting into **Important, Social, Promotions and Spam**, applied automatically to new threads and on demand via **Sort with AI** or per-thread **Classify with AI**. Categories can also be overridden manually.
- Web Push notifications on desktop and mobile PWA
- Installable PWA on desktop and mobile
- File storage in MongoDB GridFS
- Server-side HTML sanitization for incoming mail, outgoing mail and signatures (same allowlist), with remote images blocked by default in the reader.

## How it works

```
Browser ── HTTP ──> Hono server ──> MongoDB
                         │
                         ├──> Resend API (send, fetch received content)
                         └──> Web Push (VAPID)
Resend ── webhook ──> /api/webhooks/resend (Svix-verified when configured)
```

Each Node process serves the API, the built React app, and the webhook endpoint. Multiple instances can share the same MongoDB for Agenda scheduling and app state; set `REDIS_URL` to share login rate-limit counters across them. MongoDB is the only required external dependency besides Resend.

## Requirements

- Node.js **22.12+** (24 recommended)
- A MongoDB 7 database (self-hosted or Atlas)
- A Resend account with a verified sending domain
- For push: HTTPS and VAPID keys

## 1. Configure Resend

### Verify your domain

1. Add your domain (or subdomain, for example `mail.example.com`) in the Resend
   dashboard and add the DNS records it shows (`MX`, `TXT`, `CNAME`).
2. Wait until the domain status is **Verified**.
3. Enable **Receiving** for the domain and point its MX record at Resend's
   inbound host as described in
   [Resend receiving docs](https://resend.com/docs/dashboard/receiving/introduction).

Every mailbox address ends with `SENDING_DOMAIN` (e.g. `you@mail.example.com`).

### API key

Create an API key with **full access** (sending and receiving). Put it in
`RESEND_API_KEY`.

### Webhook

1. In Resend, add a webhook pointing at `https://YOUR_APP_URL/api/webhooks/resend`.
2. Subscribe it to these events:
   `email.received`, `email.sent`, `email.delivered`, `email.delivery_delayed`,
   `email.bounced`, `email.complained`, `email.failed`, `email.suppressed`.
3. Optionally copy the signing secret (`whsec_...`) into
   `RESEND_WEBHOOK_SECRET`. When set, every webhook is Svix-verified; leave it
   empty to accept unsigned JSON webhook payloads (useful for local testing or
   proxies that cannot forward Svix headers).

## 2. Generate VAPID keys

```bash
npx web-push generate-vapid-keys
```

Copy the public and private keys into `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`.
`VAPID_SUBJECT` must be a `mailto:` address, e.g. `mailto:admin@example.com`.

## 3. Environment variables

Copy `.env.example` to `.env` and fill it in. The server validates all of these
at startup and exits with a clear message naming any that are missing.

| Variable                | Required | Meaning                                                                                                   |
| ----------------------- | -------- | --------------------------------------------------------------------------------------------------------- |
| `APP_NAME`              | no       | Display name. Default `Postern`.                                                                          |
| `APP_URL`               | yes      | Public https URL of the app, e.g. `https://mail.example.com`.                                             |
| `PORT`                  | no       | HTTP port. Default `3000`.                                                                                |
| `MONGODB_URI`           | yes      | MongoDB connection string.                                                                                |
| `MONGODB_DB`            | no       | Database name. Default `postern`.                                                                         |
| `RESEND_API_KEY`        | yes      | Resend API key with full access.                                                                          |
| `RESEND_WEBHOOK_SECRET` | no       | Signing secret (`whsec_...`); optional, verifies webhooks when set.                                       |
| `SENDING_DOMAIN`        | yes      | Verified domain, no `@`, e.g. `mail.example.com`.                                                         |
| `SYSTEM_FROM_LOCALPART` | no       | Sender for system mail. Default `no-reply`.                                                               |
| `ADMIN_EMAIL`           | yes      | Login email of the first Owner. Must end with `@SENDING_DOMAIN`.                                          |
| `ADMIN_PASSWORD`        | yes      | Password of the first Owner (min 10 chars).                                                               |
| `ADMIN_FIRST_NAME`      | no       | Default `Admin`.                                                                                          |
| `SESSION_SECRET`        | yes      | Random string, at least 32 characters.                                                                    |
| `COOKIE_SECURE`         | no       | Default `true`. Set `false` only for local http.                                                          |
| `VAPID_PUBLIC_KEY`      | yes      | Web push public key.                                                                                      |
| `VAPID_PRIVATE_KEY`     | yes      | Web push private key.                                                                                     |
| `VAPID_SUBJECT`         | yes      | A `mailto:` address.                                                                                      |
| `TRUSTED_PROXY`         | no       | Set `true` behind a reverse proxy.                                                                        |
| `LOG_LEVEL`             | no       | `debug`, `info`, `warn` or `error`. Default `info`.                                                       |
| `MAX_IMAGE_MB`          | no       | Largest image a user may upload. Default `5`.                                                             |
| `USER_STORAGE_MB`       | no       | Total upload storage per user. Default `100`.                                                             |
| `GROUP_REPLY_TO_GROUP`  | no       | Reply-To the group address on group replies. Default `true`.                                              |
| `REDIS_URL`             | no       | `redis://`/`rediss://` URL for shared login rate limiting. Empty uses in-memory limits (single instance). |

## 4. Run it

### Docker (recommended)

```bash
docker build -t postern .
docker run -d --name postern -p 3000:3000 \
  --env-file .env postern
```

The image needs no volume: all state lives in MongoDB.

### Local development

```bash
# Backend (http://localhost:3000)
cd server
npm install
cp ../.env.example .env   # edit values; set COOKIE_SECURE=false for http
npm run dev

# Frontend (http://localhost:5173, proxied to the backend)
cd web
npm install
npm run dev
```

The web API client in `web/src/client` is generated with Hey API from the root `openapi.json`:

```bash
cd web && npm run api:generate
```

For local http, set `APP_URL=http://localhost:5173`, `COOKIE_SECURE=false` and
regenerate VAPID keys as above.

## 5. First login

On the first start, if no Owner exists, Postern creates one from `ADMIN_EMAIL`
and `ADMIN_PASSWORD` and gives it a personal mailbox. Log in with those
credentials. Change the password in Settings. An existing Owner's password is
never overwritten from the environment.

Create members from **Admin → Users**. Each new member gets a personal mailbox
`firstname.lastname@SENDING_DOMAIN` and must change their password on first
login. You can add a passkey for the signed-in account under Settings →
Profile and then sign out and back in with it.

## Data and backups

All state lives in MongoDB, including uploaded files (GridFS bucket `files`),
signature images, attachments, per-user group mute state (`mailboxStates`), and
multi-instance-safe Agenda job state (`agendaJobs` collection). Redis is only
used for shared login rate-limit counters when `REDIS_URL` is set.
Back up the whole database; file storage grows with uploads. Signature images
are served publicly at `APP_URL/p/<32-byte-hex-token>` so they render in sent
mail; never publish that directory or reuse tokens.

Push notifications require HTTPS (localhost is allowed by browsers for
testing). On iPhone/iPad (iOS 16.4+) Web Push only works after **Share → Add to
Home Screen**; Settings → Notifications keeps it short: install app or add to
Home Screen to get started, with results and errors shown as toasts.

## Testing

```bash
cd server && npm test      # vitest (72 tests)
cd server && npx tsc --noEmit
cd web && npm run build
```

## Project layout

```
server/   Hono API, domain, repositories, services, providers
web/      React 19 + React Router + Tailwind v4 + BoardUI
```

## License

MIT — see [LICENSE](./LICENSE).
