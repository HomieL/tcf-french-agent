# Adaptive TCF Canada French Learning Agent

A learning system that keeps a persistent learner model, plans adaptive daily French sessions,
tracks recurring errors, schedules spaced reviews, and prepares for the TCF Canada exam.
Design: [docs/design.md](docs/design.md). Learning path (zero to B2): [docs/curriculum.md](docs/curriculum.md).

## Run it

```bash
npm install
cp .env.example .env.local   # set BETTER_AUTH_SECRET; add ANTHROPIC_API_KEY for real AI feedback (optional)
npm run dev                  # http://localhost:3000
```

Visitors land on a public page and can **try it as a guest** (no sign-up) or create an account. A guest who
signs up keeps their practice history. Without an Anthropic key the app runs in **Mock AI mode**: exercises
come from the seed bank and feedback is rule-based. Local data lives in `data/pglite` (`npm run db:reset` to
start over).

## Test it

```bash
npm test            # unit + integration (in-memory Postgres, mock model, real Better Auth)
npm run test:e2e    # browser tests (Playwright); first time: npx playwright install chromium
npm run typecheck && npm run lint
```

## Deploy (Vercel + Neon)

1. Create a Neon Postgres database and copy its pooled connection string.
2. Import the repo in Vercel and set environment variables: `DATABASE_URL`, `BETTER_AUTH_SECRET`,
   `BETTER_AUTH_URL` (the production URL), `ANTHROPIC_API_KEY`, optionally `GEMINI_API_KEY` (exercise generation
   only; learner writing is never sent to Gemini), and optionally the Google/GitHub OAuth pairs
   and the spend caps (`GUEST_DAILY_USD`, `USER_DAILY_USD`, `GLOBAL_DAILY_USD`).
3. Deploy. `vercel.json` runs `npm run db:migrate` before each build, pins functions to `pdx1` (Oregon, next to
   the Neon database in us-west-2), and deploys only `main`: other branches have no database configured yet.

Server errors are recorded in the `app_errors` table (no request headers or bodies). To review production errors:
`DATABASE_URL=... npm run errors -- 24` (last 24 hours, grouped by route and message).
Learner problem reports (from "Report a problem" / "Report wrong feedback"): `DATABASE_URL=... npm run feedback -- 7`
(last 7 days; wrong-feedback reports print the exercise, the answer and how it was graded).
Activation and retention: `DATABASE_URL=... npm run metrics -- 28` (learners who started in the last 28 days;
`--json` for machine-readable output). Computed from the learner tables, so there is no tracking to install;
definitions are in `src/lib/domain/product-metrics.ts`.

Real model calls are capped per user and globally per day; past a cap, requests fall back to mock feedback
instead of failing. Guest creation is rate-limited per IP.

## Status

Phase 1 (text-only MVP) is implemented, plus the public-launch groundwork above (auth, guests, spend caps,
landing page, hosted Postgres) and **TCF writing practice**: tasks 1–3 checked against the official word ranges,
with a rubric score range and an NCLC range from the IRCC table. Exam facts live in a provenance-tracked official
rule store (`src/lib/content/official-rules.ts`). A **learning path** takes complete beginners from zero to B2:
63 original lessons in 19 units (explanation, examples with browser speech, vocabulary, tips, curated practice),
taught one at a time inside the daily sessions and gated on mastery; onboarding places learners who already know
some French. The lessons are author-written and not yet teacher-reviewed. **Words**: 3,956 core words A1–B2 (93.9% coverage of held-out public-service texts at B2) as
spaced-repetition flashcards with native-speaker recordings, built from open datasets and reviewed
([docs/vocabulary.md](docs/vocabulary.md)). **Listening**: dictation and listen-and-choose items with the browser's voice.
Speaking practice, a timed full-section mode and weekly reports are not built yet. No usage or accuracy metrics have been measured.
