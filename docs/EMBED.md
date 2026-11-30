# Add the internship portal to your own website

You do not need WordPress. The portal runs on your own free Cloudflare account, with your own database and your own sender address. Your website only needs one script tag (or one iframe). It works with plain HTML, React, Angular, Next.js on Vercel, Cloudflare Pages and any other site.

## The whole flow in 9 steps (about 20 minutes)

1. **Accounts.** Make a free Cloudflare account. Make a free account with one mail service: Resend, Brevo or MailerSend. Install Node.js 18 or newer.
2. **Copy the kit.** Unzip this kit. Open a terminal inside the folder.
3. **Database.** Run:
   ```
   npx wrangler login
   npx wrangler d1 create intern-portal
   ```
   Copy the `database_id` it prints. Then copy `server/wrangler.toml.example` to `wrangler.toml` in the main folder and paste the id.
   ```
   npx wrangler d1 execute intern-portal --remote --file server/schema.sql
   ```
4. **Mail key and sender.** In your mail service, add your sender address (or better, your domain) and verify it. Create an API key. Then run:
   ```
   npx wrangler secret put MAIL_API_KEY
   ```
   and paste the key.
5. **Settings.** In `wrangler.toml`, under `[vars]`, set `ORG_NAME`, `SUPPORT_EMAIL`, `ADMIN_EMAILS`, `MAIL_PROVIDER` (resend, brevo or mailersend), `MAIL_FROM` (your verified address), `MAIL_FROM_NAME`, optional `MAIL_REPLY_TO`.
6. **Allowed website.** Set `ALLOWED_ORIGINS` to your website address, for example `https://www.your-organisation.example`. Use commas for more than one. Include the exact scheme and host, no slash at the end.
7. **Deploy.**
   ```
   npx wrangler secret put SECRET        # type any long random text
   npx wrangler deploy
   ```
   Wrangler prints your portal address, for example `https://intern-portal.your-name.workers.dev`.
8. **Embed.** Paste the one-line embed from the next section into the page where the portal should appear.
9. **First login and test mail.** Open your page, choose Admin, enter an email from `ADMIN_EMAILS`, type the code from your inbox. Open Settings, press **Send a test mail to me**. Add your first college on the Colleges tab.

## Embed snippets

Replace `https://internships.your-organisation.example` with your portal address (the workers.dev address works too). Your website address must be in `ALLOWED_ORIGINS` for the script tag. The iframe needs no setting.

### Plain HTML
```html
<div id="pt"></div>
<script src="https://internships.your-organisation.example/embed.js" async></script>
```
Optional on the script tag: `data-theme="light"` or `data-theme="dark"`.

### Any site, iframe version (own styles stay separate)
```html
<iframe src="https://internships.your-organisation.example/" title="Internships"
        style="width:100%;min-height:900px;border:0"></iframe>
```

### React (Vite, Create React App, any bundler)
`src/InternPortal.jsx`
```jsx
import { useEffect } from 'react';

const SRC = 'https://internships.your-organisation.example/embed.js';

export default function InternPortal() {
  useEffect(() => {
    if (document.querySelector('script[data-intern-portal]')) return;
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.setAttribute('data-intern-portal', '1');
    s.setAttribute('data-target', '#pt');
    document.body.appendChild(s);
  }, []);
  return <div id="pt" />;
}
```
Use it as `<InternPortal />` on the internships page. Your dev address (for example `http://localhost:5173`) and your live address both go in `ALLOWED_ORIGINS`.

### Angular
`src/app/intern-portal.component.ts`
```ts
import { AfterViewInit, Component } from '@angular/core';

@Component({
  selector: 'app-intern-portal',
  standalone: true,
  template: '<div id="pt"></div>',
})
export class InternPortalComponent implements AfterViewInit {
  ngAfterViewInit() {
    if (document.querySelector('script[data-intern-portal]')) return;
    const s = document.createElement('script');
    s.src = 'https://internships.your-organisation.example/embed.js';
    s.async = true;
    s.setAttribute('data-intern-portal', '1');
    s.setAttribute('data-target', '#pt');
    document.body.appendChild(s);
  }
}
```
Add `<app-intern-portal />` to a page template and import the component. Dev address `http://localhost:4200` goes in `ALLOWED_ORIGINS`.

### Next.js on Vercel (App Router)
`app/internships/page.tsx`
```tsx
import Script from 'next/script';

export default function Internships() {
  return (
    <>
      <div id="pt" />
      <Script
        src="https://internships.your-organisation.example/embed.js"
        strategy="afterInteractive"
        data-target="#pt"
      />
    </>
  );
}
```
Add your Vercel address (`https://your-project.vercel.app`) and your own domain to `ALLOWED_ORIGINS`. Preview deployments get different addresses, so for previews use the iframe version, which needs no setting.

### Cloudflare Pages (or any static host)
Add the plain HTML snippet to the page. Put your `https://your-project.pages.dev` address and your own domain in `ALLOWED_ORIGINS`. If you prefer one address, add a route or custom domain so the portal Worker answers at `internships.your-domain`.

### Own domain for the portal (optional)
Cloudflare dashboard, Workers & Pages, your Worker, Settings, Domains & Routes, add `internships.your-organisation.example`.

## Database (D1)
1. `npx wrangler d1 create intern-portal` then paste the `database_id` into `wrangler.toml`.
2. `npx wrangler d1 execute intern-portal --remote --file server/schema.sql` creates 4 tables (`records`, `auth`, `kv`, `maillog`).
3. Free plan limits (Cloudflare pages checked at developers.cloudflare.com/d1/platform/limits and /pricing): 10 databases per account, 500 MB per database, 5 GB total, 5 million rows read per day, 100,000 rows written per day. The Worker free plan allows 100,000 requests per day. This is plenty for a few hundred interns.
4. **Already have 10 databases, or want to share one?** Use one database for several apps. Set `TABLE_PREFIX = "oip_"` under `[vars]`, then run the ready-made prefixed schema once: `npx wrangler d1 execute <your-database-name> --remote --file server/schema.prefixed.sql`. It creates `oip_records`, `oip_auth`, `oip_kv` and `oip_maillog`. To use another prefix, change it in both places.

## Email
1. Pick a mail service and make a free account:

   | Service | Free plan (checked on the provider pages) | `MAIL_PROVIDER` |
   |---|---|---|
   | Resend | 3,000 mails a month, up to 100 a day | `resend` |
   | Brevo | 300 mails a day | `brevo` |
   | MailerSend | 500 mails a month | `mailersend` |

   Sources: resend.com/pricing and resend.com/docs/knowledge-base/what-is-resend-pricing, help.brevo.com (FAQs: What are the limits of the Free plan), mailersend.com/pricing. Plans change, so check the page when you sign up. Login codes, college mails and status mails all count.
2. Add and **verify your sender**. A verified domain (DNS records the service shows you) gives the best delivery. Each service also explains what it needs before it will send; follow its steps. Without verification the service refuses the mail.
3. Create an API key and store it as a secret (never in `wrangler.toml`): `npx wrangler secret put MAIL_API_KEY`.
4. Set in `[vars]`: `MAIL_PROVIDER`, `MAIL_FROM` (the verified address), `MAIL_FROM_NAME` (the name people see), `MAIL_REPLY_TO` (optional, where replies go, for example your office mailbox).
5. `npx wrangler deploy`, then log in as admin, open **Settings**, press **Send a test mail to me**. A green line means the mail left. A red line shows the reason (sender not verified, wrong key, limit reached).

## Settings (wrangler.toml, under [vars])
`ORG_NAME, ORG_SHORT, SUPPORT_EMAIL, ADMIN_EMAILS, LOGO_URL, ABOUT, PROGRAMMES, PRIMARY_COLOR, THEME, HANDBOOK_URL, AGREEMENT_TEXT, TARGET_HOURS, HOURS_PER_CREDIT, MAIL_PROVIDER, MAIL_FROM, MAIL_FROM_NAME, MAIL_REPLY_TO, ALLOWED_ORIGINS, TABLE_PREFIX, CODE_IP_LIMIT, CODE_EMAIL_LIMIT`. After a change run `npx wrangler deploy`.

## If emails do not arrive
The admin home shows a red box "Some emails did not go out" when the mail service refuses a message, with the last failure. Usual causes: the sender address is not verified, the key is wrong, or the free limit is used up.

## If the portal does not show on your site
- The browser console says the request was blocked: your website address is missing or different in `ALLOWED_ORIGINS` (check `http` or `https`, `www`, and the port in development).
- You see "The internship portal could not load": the portal address in the snippet is wrong or the Worker is not deployed.

## Privacy notes
- Intern details are stored in your D1 database only. Nothing is sent to any outside service except the emails you send through your own mail service.
- Test mode (`MAIL_PROVIDER = "log"` with `ALLOW_LOG_MAIL = "yes"`) writes mails, including login codes, into the database instead of sending them. Never use it on a live site.
