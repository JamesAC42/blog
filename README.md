# blog

The site at jamescrovo.com: a home page (projects, activity, writing, about,
watching, telemetry), an articles index, article pages, and an admin where
every word, project and post is entered.

Next.js 16 (App Router), React 19, TypeScript, Prisma with Postgres.

## How it is put together

- **Nothing is written into the code.** Site copy, projects and settings are
  JSON documents in the `SettingsKV` table (`v2.copy`, `v2.projects`,
  `v2.settings`). A section with no content is not rendered, so a fresh
  database gives a page with only the name on it.
- **Posts** are rows in `BlogPost`. The published body is a Markdown file,
  `content/blog/<id>.md` (a volume in production). The editor's working copy
  is `BlogPost.draft`, and every publish adds a `PostRevision`. A post
  scheduled for later is published with a date in the future.
- **Uploads** go to object storage (Cloudflare R2 through the S3 API) and are
  listed in `MediaAsset`. Without a bucket, and only outside production, they
  are written to `content/media/` and served at `/media/...`.
- **Outside data** is fetched on the server and cached in memory and in the
  database (`v2.cache.*`), keeping the last good copy when a fetch fails:
  GitHub contributions (activity), AniList (watching), Umami (telemetry and
  views per post). Each block is left out when it is switched off, not set up,
  or has no data.
- **Look and behaviour** come from the approved mockup. Its CSS lives in
  `src/styles/`, the markup is produced by server components, and its scripts
  are TypeScript modules in `src/client/` (public pages) and `src/admin/`
  (admin), mounted by small client components.

```
src/app/(site)/         home, /articles, /articles/[slug]
src/app/admin/          the admin (one page, client-side sections)
src/app/api/admin/      the admin's API; every handler checks the session
src/lib/content/        copy, projects, settings, posts (zod schemas, reads, writes)
src/lib/markdown/       the article renderer and the list behind the Markdown guide
src/lib/integrations/   GitHub, AniList, Umami, cache
prisma/                 schema, migrations, local seed
```

## Local development

Needs Node 22 or newer and a Postgres database.

```bash
npm ci
cat > .env <<'EOF'
DATABASE_URL="postgresql://postgres@127.0.0.1:5432/blog"
JWT_SECRET="any long random string, 32 characters or more"
ADMIN_USERNAME="admin"
ADMIN_PASSWORD_HASH="<output of: node makehash.js 'a password'>"
EOF
npx prisma migrate deploy
npm run seed          # optional: sample content, see below
npm run dev
```

Open http://localhost:3000 (use `localhost`, not `127.0.0.1`, or the dev
server will not hydrate) and sign in at `/login`.

In `.env`, write each `$` of the password hash as `\$`.

### Sample content

`npm run seed` fills a local database with the sample copy, projects,
screenshots, posts and data blocks from the design mockup, so there is
something to look at and copy from. `npm run seed -- --reset` replaces it.

The seed refuses to run when `NODE_ENV` is `production`, and `prisma/seed*`
is left out of the Docker image. Production content only ever comes from the
admin.

### Checks

```bash
npm run typecheck
npm run lint
npm test                                   # unit tests
TEST_DATABASE_URL="postgresql://postgres@127.0.0.1:5432/blog_test" npm test
                                           # adds the tests that need a migrated, empty database
npm audit
```

## Environment

| Variable | Needed | What it is for |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres |
| `JWT_SECRET` | yes | signs the admin session; 32 characters or more |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` | yes | the one admin account (`node makehash.js <password>`) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (build time), `TURNSTILE_SECRET_KEY` | in production | bot check on the sign-in form; sign-in is refused in production without it |
| `AWS_S3_ENDPOINT`, `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_PUBLIC_BASE_URL` | for uploads | R2 or S3; see `src/lib/storage.ts` |
| `UMAMI_TOKEN`, `UMAMI_WEBSITE_ID`, `UMAMI_API_URL` | for telemetry | reads visits and views per post |
| `UMAMI_SCRIPT_URL` | no | the page-view tracker loaded on public pages in production; defaults to the one the previous site used, `off` disables it |
| `GITHUB_TOKEN` | for activity | a token that can read the contribution calendar; private repositories are shown as "private" unless switched on in the admin |
| `NEXT_PUBLIC_SITE_URL` | no | canonical address for RSS and the sitemap; defaults to https://jamescrovo.com |
| `NEXT_PUBLIC_BUILD_SHA` (build time) | no | commit shown on the footer badge; set by the deploy workflow |

The admin's setup page shows which of these connections are working. It
shows names only, never values.

## Deploying

A push to `main` runs `.github/workflows/deploy-docker.yml`: it builds the
image, pushes it to GHCR, and the sites server pulls and starts it (see
`deploy/sites/` in the hanbok repository). The container applies new
database migrations when it starts, then serves on port 3000. Its filesystem
is read-only apart from `/srv/app/content`, which holds the published post
files.

### Moving from the previous site

The `redesign` migration only adds tables and columns, and it sets every
published post back to draft with its original date kept (their ids are
recorded under `v2.launch.was-published`, and the migration file shows the
one statement that undoes it). Nothing is deleted:
the old site's tables stay in the database, unused. Republishing a post from
the admin puts it back at `/articles/<slug>` under its original date, and
`/blog/<slug>` redirects there.
