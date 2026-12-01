# BGCS Clubhouse

The BITS Goa Cubing Society website brings together campus and open events, workshop RSVPs, head-to-head Elo, solve records, member algorithms, browser-based practice, and a puzzle studio with a sticker-pattern editor and sliding puzzle.

## Run locally

From this directory with Node.js 22.13 or newer:

```sh
node server/local.mjs
```

Open `http://127.0.0.1:3000`. The app creates a local SQLite database in `.data/`. Use `PORT` to change the port or `BGCS_DB_PATH` to select a different database. The default local mode gives each browser a test profile and enables event creation.

To test Google sign-in against SQLite, copy `.env.example` to `.env`, supply the OAuth credentials for a test Web application, and register `http://127.0.0.1:3000/auth/google/callback` as its redirect URI. Start the server with `node --env-file=.env server/local.mjs` and open the same loopback origin.

## Prepare a production deployment

1. Select the exact HTTPS site origin. On Sites, the site needs anonymous entry so visitors can browse open events and reach Google sign-in. The clubhouse checks membership inside the app. A host-level ChatGPT sign-in gate would add a second login.
2. In Google Auth Platform, create a **Web application** OAuth client and register `https://your-site.example/auth/google/callback` using the exact production origin. Use an Internal audience if the club's Google Cloud project is part of the BITS Workspace organization. The club's Google administrator can confirm the hosted-domain claim for campus accounts. [Google OAuth setup](https://support.google.com/cloud/answer/15544987?hl=en)
3. Set `BGCS_PUBLIC_ORIGIN` to the production origin, and add `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` to the host runtime. Store the secret using the host's secret settings. Set `BGCS_ORGANIZER_EMAILS` to the comma-separated verified BITS Goa emails of the organizers who can create events.
4. Run `node server/build.mjs` to produce `dist/server/index.js`. Deploy the Worker with a D1 database bound as `DB`. Apply the SQL migrations from `drizzle/` in order. The Sites deployment archive includes these migrations through the existing `.openai/hosting.json` configuration.
5. On the live origin, confirm a BITS Goa Google account can open the campus calendar and sign out. Confirm a non-campus account is rejected and a signed-out visitor can still browse open events.

If the Google project uses an External audience and Google requests domain verification, use a domain the club can verify. Run the local Worker and OAuth integration check with `node server/build.mjs && node --test server/auth.test.mjs`. The test uses signed fixtures and an in-memory database. [Google domain verification](https://support.google.com/cloud/answer/13804266?hl=en)

By default accepted email addresses end in `@goa.bits-pilani.ac.in`. The server also checks Google's verified email and Workspace domain claims. `BGCS_EMAIL_DOMAINS` and `GOOGLE_WORKSPACE_DOMAINS` accept explicit comma-separated allowlists. [BITS Goa account domain](https://ikac.bits-pilani.ac.in/NAAC-SSR-CYCLE-4/Criteria-4/4.4.2/PGHD_A/COMPLAINT_MANAGEMENT_SYSTEM_GOA.pdf#page=2) · [Google ID-token claims](https://developers.google.com/identity/openid-connect/reference)

## Club and practice data

Organizers can post campus and open events from Events. The calendar uses Goa time. Example calendar entries are labeled and give way to club events when an organizer publishes the first one.

Club members set a display name and can then submit solves, contribute algorithms, and report matches. Official Elo updates after the opponent confirms. The practice ladder uses example opponents and separate scores. The quick timer and Practice Lab share local solve history. Practice sessions, camera clips, saved algorithms and puzzle scores stay in the browser. Attach a video link to share a recording with a solve.
