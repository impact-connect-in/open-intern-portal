# Standalone server (Cloudflare Worker + D1)

Full guide: [../docs/EMBED.md](../docs/EMBED.md). Copy `server/wrangler.toml.example` to `wrangler.toml`, create the D1 database, run `server/schema.sql` (or `server/schema.prefixed.sql` with `TABLE_PREFIX = "oip_"` to share a database), set the secrets and run `npx wrangler deploy`. Edit the page in `app/`, then `node build.mjs`.
