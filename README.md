# BGCS Clubhouse

The BITS Goa Cubing Society website brings together campus and open events, workshop RSVPs, head-to-head Elo, solve records, algorithms, and the Practice Lab. Shapeshifter includes Square-1 slice drills and a timer for physical shape puzzles. Cube Art lets members design, save, share, and export cube mosaics.

## Run locally

Use Node.js 22.13 or newer.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. Local mode uses SQLite in `.data/` and gives each browser a test profile. Use `PORT` or `BGCS_DB_PATH` to override the port or database. To try Google OAuth locally, copy `.env.example` to `.env`, supply a Google Web client registered for `http://127.0.0.1:3000/auth/google/callback`, and start `node --env-file=.env server/local.mjs`.

## Deploy to Vercel

1. Create or select a Vercel project, run `vercel login` if needed, then run `vercel link` from the repository root. If a custom domain will be used, assign it to the project in Vercel. The public production origin must allow guest traffic so open events and Google sign-in are reachable. [Vercel CLI deployment](https://vercel.com/docs/cli/deploying-from-cli)
2. Create a Turso **libSQL** database and a write-capable database token. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the ignored `.env.vercel` file. If the file does not exist, create it from `.env.vercel.example`. [Turso libSQL client](https://tursodatabase.github.io/libsql-client-ts/interfaces/Client.html)
3. Set `BGCS_PUBLIC_ORIGIN` to the production HTTPS origin. Register that exact origin plus `/auth/google/callback` as an authorized redirect URI for a Google **Web application** client. Fill in `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`. Use an Internal audience if the client is owned by the BITS Workspace. Add organizer campus emails in `BGCS_ORGANIZER_EMAILS` as a comma-separated list. [Google OAuth setup](https://support.google.com/cloud/answer/15544987?hl=en)
4. Run the deployment command.

```sh
npm ci
npm run deploy:vercel
```

The script runs the build checks and tests, applies outstanding SQL migrations to Turso, updates the linked project's production variables, and calls `vercel deploy --prod`. It sends secret values through stdin and checks the profile and open-events endpoints on the production origin. The project keeps browser assets static and routes `/api/*` and `/auth/*` through the Vercel function. To verify the code locally without deploying, run `npm run deploy:vercel -- --check`.

The first live Google sign-in should be checked with an actual BITS Goa account. The app defaults to verified `@goa.bits-pilani.ac.in` email addresses and checks Google's Workspace claim. Set `BGCS_EMAIL_DOMAINS` and `GOOGLE_WORKSPACE_DOMAINS` to override the default exact allowlists. [Google ID token claims](https://developers.google.com/identity/openid-connect/reference)

## Saved activity

Profiles, RSVPs, confirmed match results, records, and submitted algorithms are stored in the database. Signed-in practice solves, recall attempts, Shapeshifter attempts, and saved mosaics sync to the member's account. Retries are scoped to the originating account. Guests can use browser storage and signed-in members can explicitly import earlier device solves. Recorded video files can be downloaded from Practice Lab and linked when submitting a record.
