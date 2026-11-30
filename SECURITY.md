# Security

## Reporting a problem
Please do not open a public issue for a security problem. Use GitHub's private "Report a vulnerability" button on the Security tab of this repository. Say what you found and how to repeat it. We will reply in plain words and fix it as fast as we can.

## What the portal does
- Login uses a 6 digit emailed code. Codes expire and are rate limited per email and per address (`CODE_EMAIL_LIMIT`, `CODE_IP_LIMIT`).
- Session tokens are stored hashed. The `SECRET` you set signs codes and tokens. Keep it private and long.
- Only emails listed in `ADMIN_EMAILS` can log in as admin.
- The API allows only the websites listed in `ALLOWED_ORIGINS` to call it from a browser.
- Your mail key is stored as a Cloudflare secret, never in a file.

## Your part
- Never turn on test mail mode (`MAIL_PROVIDER = "log"`) on a live site. It writes login codes into the database.
- Keep `wrangler.toml` free of secrets and do not commit it.
- Remove admin emails of people who leave.
