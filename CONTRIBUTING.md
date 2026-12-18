# Contributing to BGCS Clubhouse

## Run the site locally

Fork the repository, clone your fork, and work on a branch based on `main`. Use Node.js 22.13 or later.

```sh
git switch -c your-change
npm ci
npm run dev
```

Open http://127.0.0.1:3000. The local server uses SQLite and gives each browser a test profile. It supports trying club features without Google OAuth, Turso, or Vercel credentials.

## Open a pull request

Run `npm run build` and `npm test` before submitting. Push your branch to your fork, then open a pull request targeting `main` in the BGCS repository. Summarize what changed and how you tested it. Include a screenshot for visible changes.

Commit source, migrations, and sample configuration when relevant. Keep real credentials, member data, local databases, and generated deployment artifacts outside commits.
