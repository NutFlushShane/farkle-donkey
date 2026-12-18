@AGENTS.md

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # start dev server (http://localhost:3000)
npm run build    # production build
npm run start    # start production server
npm run lint     # ESLint
npx tsc --noEmit # type-check without building
FARKLE_GOOGLE=off npx ampx sandbox   # personal cloud backend for dev; writes amplify_outputs.json
```

`amplify_outputs.json` is generated (gitignored) and `src/lib/online.ts` imports it, so `npm run build` needs a
sandbox or `npx ampx generate outputs --branch main --app-id d37gblyi2e62l1` first.
`FARKLE_GOOGLE=off` leaves Google sign-in out of the sandbox (it has no Google secrets); email codes still work.

No test runner is configured yet.

## Architecture

Next.js 16 App Router, static export (`output: "export"`). TypeScript, Tailwind CSS v4, and ESLint are configured.

- `src/app/` — App Router root. `layout.tsx` is the root layout; `page.tsx` is the home route. Icons and the OG image are static PNGs in `src/app/`; `manifest.ts` is the PWA manifest.
- `src/lib/` — pure game logic: `farkle.ts` (scoring), `game.ts` (reducer; dice values arrive on the action), `bot.ts` (computer opponent, expected-value table), `sfx.ts` (WebAudio synth), `storage.ts`, `quips.ts`.
- `src/components/` — `FarkleGame.tsx` (root of `/`: screen in `?play=` (home, `solo`/`pass` setup, `table`), persistence, bot driver), `Home.tsx` (continue card, the three modes, online your-turn badge), `Setup.tsx` (solo and pass & play, each remembering its own table), `useTableFx.ts` (dice settle, sounds), `Board.tsx` (game screen), `Dice.tsx` (CSS 3D dice), `Screens.tsx` (handoff, game over), `ui.tsx` (shared page shell, house rules, sheets), `fx.tsx`.
- Online play (`/online/`, client-only): `Online.tsx` (sign-in, player name, lobby, new-game sheet, turn alerts), `OnlineGame.tsx` (one game: subscribe, send moves, replay a farkle before the dice move on), `src/lib/online.ts` (Amplify client; the home page imports it lazily, only when signed in), `src/lib/push.ts` + `public/sw.js` (Web Push; iOS needs the app added to the Home Screen).
- `amplify/` — Amplify Gen 2 backend: Cognito (email one-time code + Google), AppSync/DynamoDB models `Player` (unique player name) and `Game` (readable by its players only). Clients never write models: every write is a custom mutation (`claimHandle`, `newGame`, `move`, `hideGame`: a finished game leaves a player's list, and is deleted once every player has removed it) handled by `functions/farkle-api`, which rolls the dice server-side and runs `src/lib/game.ts`'s reducer, with a version check on each update (an out-of-date move gets the current game back, not an error). AppSync can be slow for an hour (Dec 17, 2026): `move` gives each AppSync call 6 s and one retry (`patient`), the function has 25 s, and phones re-check the game before showing a failed move and resubscribe when the live feed drops. A farkle passes the dice in the same move; `Game.farkle` keeps the farkled roll for phones to show. Turn alerts: when the turn passes (or the game ends), farkle-api queues a job on an SQS delay queue (`amplify/backend.ts`, 30 s); `functions/farkle-push` sends a Web Push unless the turn has moved on or the player has had an online page open since (`seen` sets `Player.seenAt`). Subscriptions are `PushSub` rows. The VAPID public key is `src/lib/push-key.ts`; the private key is the `VAPID_PRIVATE_KEY` secret (SSM `/amplify/shared/d37gblyi2e62l1/VAPID_PRIVATE_KEY` in prod; the sandbox has its own). AppSync returns `Game.playerIds` as just the username (the part after the last `::`; for Google sign-ins it differs from the sub) though they are stored as `sub::username`; compare users on that part.
- `src/` path alias `@/*` maps to `src/*`.
- Brand matches prosperdonkey.com: Newsreader / Instrument Sans / JetBrains Mono via `next/font/google`; colour tokens in `globals.css` `@theme`. Donkey art in `public/` is cut from the website's `public/brand/donk-*.png`.
- Tailwind CSS v4 with PostCSS (`postcss.config.mjs`). Uses the new `@tailwindcss/postcss` plugin — no `tailwind.config` file.
- ESLint flat config (`eslint.config.mjs`) with `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript`.

## Deploying

Pushing to `main` deploys: `.github/workflows/deploy.yml` assumes the `farkle-donkey-github-deploy` IAM role (GitHub
OIDC, `main` only), runs `ampx pipeline-deploy` for the backend, builds, and uploads `out/` to the manual-deploy
Amplify app `d37gblyi2e62l1` (farkle.prosperdonkey.com). Google sign-in reads SSM SecureStrings
`/amplify/shared/d37gblyi2e62l1/GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`; the Google OAuth client's redirect URI
is `https://09454e767f63d01bcb2b.auth.us-east-1.amazoncognito.com/oauth2/idpresponse`.

## After a release players would notice

Keep the website's game page current: https://prosperdonkey.com/games/farkle/ (website repo,
`src/app/games/_games.ts`, the `farkle` entry). When a release changes something a player would notice
(a new mode, rule, setting, bot level or look), update the entry's `status`, `summary`, `pitch` and `steps`.
When the look changed, rebuild here (`npm run build`; `out/` must match the live site), re-shoot with
`node ~/Projects/prosper-donkey/website/.claude/skills/post/shoot-farkle.mjs <out-dir>` and re-encode the
keepers to `website/public/games/farkle/` (straight, kept, setup; 520px wide webp). Run `npm run lint` in the
website before pushing its `main`, which deploys it. Facts from the code only, and no gambling words (bet,
wager, win money). Tell Shane what changed on the page.

The footer credit ("A Prosper Donkey joint" in `src/components/FarkleGame.tsx`) should link to
https://prosperdonkey.com/games/farkle/, not the home page.

## Next.js 16 Breaking Changes

This project runs **Next.js 16**, which has significant breaking changes from v14/v15 that likely differ from training data. Read `node_modules/next/dist/docs/` before writing code involving any of these areas:

**Async Request APIs** — `cookies()`, `headers()`, `draftMode()`, `params`, and `searchParams` are now async-only. No synchronous access:
```ts
// page.tsx
export default async function Page(props: PageProps<'/blog/[slug]'>) {
  const { slug } = await props.params
  const searchParams = await props.searchParams
}
```
Run `npx next typegen` to generate `PageProps`, `LayoutProps`, `RouteContext` helpers.

**`middleware` → `proxy`** — The `middleware.ts` convention is deprecated. Use `proxy.ts` with a named `proxy` export. Edge runtime is not supported in `proxy`; use `middleware` if edge runtime is needed.

**Caching** — `revalidateTag` now requires a second `cacheLife` profile argument. Use `updateTag` in Server Actions for immediate expiration. Read `node_modules/next/dist/docs/01-app/02-guides/caching-without-cache-components.md` before implementing caching.

**Turbopack by default** — Both `next dev` and `next build` use Turbopack. Custom webpack configs will cause build failures. Use `--webpack` flag to opt out.

**ESLint flat config** — `next lint` command is removed; use `eslint` directly (already reflected in `package.json`).

**Scroll behavior** — Next.js no longer overrides `scroll-behavior: smooth` during navigation. Add `data-scroll-behavior="smooth"` to `<html>` if previous behavior is needed.

**Image defaults changed** — `minimumCacheTTL`, `imageSizes`, and `qualities` have new defaults. Check `node_modules/next/dist/docs/01-app/02-guides/upgrading/version-16.md` if configuring `next/image`.

Full v16 upgrade guide: `node_modules/next/dist/docs/01-app/02-guides/upgrading/version-16.md`
