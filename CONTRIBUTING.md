# Contributing to Postern

Thanks for helping! Postern aims to stay small, readable, and safe.

## Setup

See the root `README.md` for running the server and web app locally.

## Ground rules

- **Small files, clear names.** One class per file in the server. Routes parse,
  services decide, repositories touch MongoDB.
- **No `any` in business code.** Depend on interfaces (`EmailProvider`,
  `PushNotifier`) so tests can use fakes.
- **Typed errors.** Throw `NotFoundError`, `ForbiddenError`, `ValidationError`,
  `AuthError`; the global handler maps them to HTTP responses.
- **Never trust the client** for `from`, `userId`, `mailboxId`, or permissions.
- **Sanitize everything** that came from an email. Treat mail as hostile.

## Tests

```bash
cd server
npm test
npx tsc --noEmit
```

Add tests next to the code (`*.test.ts`) for logic that has rules: address
generation, `RecipientResolver`, `ThreadingService`, sanitizing, permissions,
password rules, and signature HTML.

## Security

Please do not open a public issue for a vulnerability. Email the maintainers
privately instead.

## Commits

- Keep changes focused; one concern per pull request.
- Describe what changed and why.
