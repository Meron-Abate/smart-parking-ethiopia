# Deploying to Vercel

The app is a standard Next.js 15 project. Vercel hosts the web app and the API. The database must be a hosted
PostgreSQL **with the PostGIS and pg_trgm extensions** (map search depends on them). Vercel does not offer that itself;
[Neon](https://neon.tech) and [Supabase](https://supabase.com) both do, and both have free tiers.

## 1. Database (Neon example)

1. Create a Neon project in a region close to your users (for example Frankfurt `eu-central-1`, which matches `fra1` in `vercel.json`).
2. Copy two connection strings from the Neon dashboard:
   - **Pooled** (the host contains `-pooler`): used by the app. Add `?sslmode=require&pgbouncer=true&connection_limit=1`.
   - **Direct** (no `-pooler`): used only for migrations and seeding from your PC.
3. Apply the schema from your PC, using the **direct** string:
   ```bash
   DATABASE_URL="<direct string>?sslmode=require" npx prisma migrate deploy
   ```
   The first migration enables `postgis` and `pg_trgm` itself.

## 2. Reference and demo data (optional)

```bash
DATABASE_URL="<direct>" npm run db:seed:landmarks                                      # 41 Addis landmarks for destination search
DATABASE_URL="<direct>" SEED_PASSWORD="<a strong password>" npm run db:seed           # demo admin/owner/attendant/driver accounts
DATABASE_URL="<direct>" SEED_PASSWORD="<same>" npm run db:seed:demo                   # 16 demo car parks
```

**Always set `SEED_PASSWORD` on a public database.** Without it every demo account gets `Passw0rd!dev`, which is
published in the README, so anyone could sign in as the platform admin.

## 3. Vercel project

1. Push the branch to GitHub and import the repository in Vercel (framework: Next.js; the defaults are right).
   `postinstall` runs `prisma generate`.
2. Environment variables (Project → Settings → Environment Variables):

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | the **pooled** Neon string |
   | `AUTH_SECRET` | 48 random bytes: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
   | `APP_ORIGIN` | the site's public URL, e.g. `https://smart-parking-ethiopia.vercel.app` (no trailing slash). The CSRF check compares against it, so sign-in fails if it's wrong |
   | `PAYMENT_PROVIDER` | `mock` |
   | `ALLOW_MOCK_PAYMENTS` | `true` for a demo or staging site only: lets the test payment page work in a production build. Remove it once a real provider is connected |
   | `CRON_SECRET` | another long random string; Vercel Cron sends it to `/api/cron/sweep` |

3. Deploy, then set `APP_ORIGIN` to the final URL and redeploy if the URL changed.

## 4. Scheduled job

`vercel.json` schedules `/api/cron/sweep` daily at 03:00 UTC: expired holds, no-shows, payments whose webhook never
arrived, and refund retries. The **Hobby plan allows only daily cron jobs**. That's enough for a demo, because expired
holds are also released on every booking read and write. For real operation use the Pro plan and change the schedule to
`* * * * *` (every minute).

## 5. Known limits on serverless

- The rate limiter is in memory, per function instance, so limits are approximate on Vercel. Move it to Redis
  (for example Upstash) before real traffic.
- Map tiles come from OpenStreetMap's public servers; production needs a tile provider agreement.
- Don't run `next build` locally while `npm run dev` is running: both write to `.next`.
