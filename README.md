# Impact Connect Intern Portal

A free internship module for organisations. Interns apply and log daily work. Colleges review. Admins approve, allocate work and issue certificates. Login is an email code: no passwords, no user accounts to manage.

Two ways to run it, same screens:

| Way | For | Folder |
|---|---|---|
| **Standalone** (Cloudflare Worker + D1 database) | Any website: plain HTML, React, Angular, Next.js, Cloudflare Pages | [`standalone/`](standalone) |
| **WordPress plugin** | WordPress sites, shortcode `[icip_intern_portal]` | [`wordpress-plugin/`](wordpress-plugin) |

![Login screen, light and dark, 390 px wide](screenshots/login.png)

## What you get
- Interns apply, sign the agreement, finish a short orientation course, log hours with proof links, send a project report.
- Colleges log in with their College ID, approve the agreement, add students, review and give marks.
- Admins approve applicants, allocate work, verify colleges, issue certificates with a number, and see a mail health box.
- Looks good on a phone (built and tested at 390 px) in light and dark.
- All data stays in your own database. Mail goes out from your own sender address.
- Free to run: Cloudflare free plan and a free mail plan are enough for a few hundred interns.

## Quick start (standalone)
Full numbered guide with copy-paste snippets for HTML, React, Angular, Next.js and Cloudflare Pages: [`docs/EMBED.md`](docs/EMBED.md).

```
cd standalone
cp server/wrangler.toml.example wrangler.toml     # fill in your details
npx wrangler d1 create intern-portal              # paste the database_id into wrangler.toml
npx wrangler d1 execute intern-portal --remote --file server/schema.sql
npx wrangler secret put MAIL_API_KEY
npx wrangler secret put SECRET
npx wrangler deploy
```
Then add one line to your site:
```html
<div id="pt"></div>
<script src="https://YOUR-PORTAL-ADDRESS/embed.js" async></script>
```

## Quick start (WordPress)
See [`wordpress-plugin/INSTALL.md`](wordpress-plugin/INSTALL.md).

## Build from source
The standalone page is `standalone/app/*`; `node build.mjs` (inside `standalone/`) writes `public/portal.js` and `public/portal.css`. No dependencies. Icons are inline SVG: no font or network needed.

## Contributing and security
- [CONTRIBUTING.md](CONTRIBUTING.md)
- [SECURITY.md](SECURITY.md)

## Licence
MIT, see [LICENSE](LICENSE). Chosen over Apache-2.0 because it is the simplest, it matches the WordPress plugin listing, and it is easy for local and growing organisations to adopt.

Started by Santosh at [Impact Connect](https://impact-connect.in).
