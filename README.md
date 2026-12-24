# Tourny

Run a tournament from the draw to the final: groups, single elimination, or upper and lower
brackets, with seeding, scheduling, scores, standings, and a page to share.

One Cloudflare Worker serves everything: an Angular app as static assets, and a Hono API on D1.

| Folder        | What is in it                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `shared/`     | The rules: drawing matches, results and advancement, standings, scheduling. Used by both sides |
| `worker/`     | API, sign-in, database access                                                                  |
| `migrations/` | D1 schema                                                                                      |
| `src/`        | Angular app. The guide at `/guide` is `src/app/pages/guide.ts`                                 |

## Develop

```sh
bun install
bun run db:migrate:local
bun run start        # app on http://localhost:4200, API on :8787
```

Locally, the sign-in link is shown on the page instead of being emailed.

`bun run test` runs the rules and the API (in the Workers runtime, with a real local D1).
`bun run typecheck`, `bun run lint` and `bun run fmt` do the rest.

## Deploy

Once, with the values going into the constants at the top of `cloudflare.config.ts`:

1. `cf d1 create --name tourny`, and put its id in `DATABASE_ID` and in the `db:migrate:local` script.
2. Set `DOMAIN` to serve the app from your own domain. Without it, it runs on `workers.dev`.
3. Set up at least one way to sign in:
   - Email: onboard a sending domain in Cloudflare Email Service, and set `EMAIL_FROM`.
   - GitHub: create an OAuth app with the callback `https://<domain>/api/auth/github/callback`, set
     `GITHUB_CLIENT_ID`, and deploy with `GITHUB_CLIENT_SECRET` in a file passed to
     `--secrets-file`.

Then, for every release:

```sh
cf d1 migrations apply <DATABASE_ID>
bun run deploy
```

`cf deploy` runs with `--prebuilt` because its framework detection stops when it finds Angular and
Vite in one project.

## Good to know

- Match times are wall-clock times at the venue, stored without a time zone.
- Changes that would delete recorded results answer 409. The app asks, then retries with `?force=1`.
- A later stage is filled with places, such as "1st in Group A", so it can be drawn and scheduled
  before the stage before it is played. Names follow as each group finishes, and corrections carry on
  into later stages.
- A match can be scored point by point. Every tap is kept in `match.live` and replayed by the rules in
  `shared/scoring.ts`; the games it finishes are written to the ordinary result.
- Live scores reach viewers and the big screen (`/tournaments/<id>/screen`) through one Durable Object
  per tournament, `worker/live.ts`. Without a connection, pages load again every 30 seconds.
- A match timer is saved as what was left and when it was started, by the server's clock. Every screen
  counts down by itself from there, after comparing its own clock with `/api/time`.
- The app speaks nine languages (`src/app/i18n/`). It follows the browser and falls back to English.
  Each one is loaded only when used. To add a text, put it in `en.ts` (or `shared/errors.ts` for the
  API) and translate it in the other files; the build fails if one is missing.
- Byes never become matches; the participant starts a round later.
