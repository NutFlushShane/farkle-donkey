'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Hub } from 'aws-amplify/utils'
import { DEFAULT_SETTINGS } from '@/lib/game'
import {
  claimHandle, client, confirmEmailCode, currentUserId, myPlayerName, newGame, parseState, sameUser, sendEmailCode,
  signInWithGoogle, signOutEverywhere, type Game, type PlayerName,
} from '@/lib/online'
import { Ears } from './Dice'
import OnlineGame from './OnlineGame'
import { Avatar } from './ui'

const TARGETS = [2_500, 5_000, 10_000]

// The ?g= in the URL is the open game; everything else is the lobby.
function useGameParam() {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    const read = () => setId(new URLSearchParams(location.search).get('g'))
    read()
    addEventListener('popstate', read)
    return () => removeEventListener('popstate', read)
  }, [])
  const go = useCallback((next: string | null) => {
    history.pushState(null, '', next ? `?g=${encodeURIComponent(next)}` : location.pathname)
    setId(next)
  }, [])
  return [id, go] as const
}

export default function Online() {
  const [me, setMe] = useState<string | null | undefined>(undefined)
  const [name, setName] = useState<PlayerName | null | undefined>(undefined)
  const [gameId, go] = useGameParam()

  useEffect(() => {
    const check = () => currentUserId().then(setMe)
    check()
    return Hub.listen('auth', ({ payload }) => {
      if (['signedIn', 'signedOut', 'signInWithRedirect', 'signInWithRedirect_failure'].includes(payload.event)) check()
    })
  }, [])

  useEffect(() => {
    if (!me) return
    let alive = true
    myPlayerName(me).then(p => alive && setName(p)).catch(() => alive && setName(null))
    return () => { alive = false }
  }, [me])

  if (me === undefined || (me && name === undefined)) return <p className="grid min-h-dvh place-items-center text-sand">Pulling up a chair…</p>
  if (!me) return <SignIn />
  if (!name) return <PickName onDone={setName} />
  if (gameId) return <OnlineGame id={gameId} me={me} onBack={() => go(null)} />
  return <Lobby me={me} name={name} onOpen={go} onSignOut={() => { setName(undefined); signOutEverywhere() }} />
}

// ---------------------------------------------------------------------------

function Shell({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sand hover:text-cream">
          <Ears className="h-4 w-4" />
          <span className="font-display text-[15px] font-semibold">Farkle</span>
        </Link>
        {right}
      </header>
      {children}
    </div>
  )
}

function Hero({ eyebrow, title, sub }: { eyebrow: string; title: string; sub: string }) {
  return (
    <section className="fade-up mt-8 mb-6">
      <p className="eyebrow mb-2 text-brass">{eyebrow}</p>
      <h1 className="font-display text-[44px] leading-none font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 font-display text-lg text-sand italic">{sub}</p>
    </section>
  )
}

const card = 'fade-up rounded-3xl bg-walnut/90 p-4 ring-1 ring-sand/10'
const input = 'w-full rounded-2xl bg-walnut-2 px-4 py-3 text-[16px] font-medium text-cream placeholder:text-muted/70 focus:ring-2 focus:ring-brass focus:outline-none'
const primary = 'h-14 w-full rounded-2xl bg-gradient-to-b from-brass-bright to-brass text-lg font-bold text-walnut shadow-[0_8px_24px_rgba(217,178,111,0.3),inset_0_1px_0_rgba(255,255,255,0.6)] transition-transform active:scale-[0.98] disabled:opacity-40'

function Problem({ text }: { text: string | null }) {
  return text ? <p className="mt-2 text-[13px] text-rust" role="alert">{text}</p> : null
}

const message = (e: unknown) => (e as Error)?.message || 'Something went wrong. Try again.'

// ---------------------------------------------------------------------------

function SignIn() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [mode, setMode] = useState<'signin' | 'signup' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (f: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try { await f() } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }

  return (
    <Shell>
      <Hero eyebrow="Play online" title="Play a friend" sub="Each on your own phone. Take your turn whenever." />

      <section className={card}>
        <button onClick={() => run(signInWithGoogle)} disabled={busy} className="flex h-13 w-full items-center justify-center gap-3 rounded-2xl bg-cream font-semibold text-walnut transition-transform active:scale-[0.98] disabled:opacity-50">
          <GoogleMark /> Continue with Google
        </button>

        <div className="my-4 flex items-center gap-3 text-[12px] text-muted"><span className="h-px flex-1 bg-sand/15" />or use email<span className="h-px flex-1 bg-sand/15" /></div>

        {mode ? (
          <form onSubmit={e => { e.preventDefault(); run(() => confirmEmailCode(email.trim(), code.trim(), mode)) }}>
            <p className="mb-2 text-[14px] text-sand">We emailed a code to <b className="text-cream">{email}</b>.</p>
            <input value={code} onChange={e => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="Code" aria-label="Code from the email" className={`${input} num tracking-[0.3em]`} />
            <button disabled={busy || code.trim().length < 6} className={`${primary} mt-3`}>Sign in →</button>
            <button type="button" onClick={() => { setMode(null); setCode('') }} className="mt-2 w-full py-2 text-[13px] text-muted hover:text-cream">Use a different email</button>
          </form>
        ) : (
          <form onSubmit={e => { e.preventDefault(); run(async () => setMode(await sendEmailCode(email.trim()))) }}>
            <input value={email} onChange={e => setEmail(e.target.value)} type="email" autoComplete="email" placeholder="you@example.com" aria-label="Email" className={input} />
            <button disabled={busy || !email.includes('@')} className={`${primary} mt-3`}>Email me a code</button>
          </form>
        )}
        <Problem text={error} />
      </section>

      <p className="mt-6 text-center text-[12px] text-muted">
        We keep your player name and games so you can play across devices.{' '}
        <a href="https://prosperdonkey.com/privacy/#games" className="underline decoration-sand/30 underline-offset-2 hover:text-cream">Privacy</a>
      </p>
    </Shell>
  )
}

function PickName({ onDone }: { onDone: (p: PlayerName) => void }) {
  const [handle, setHandle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ok = /^[A-Za-z0-9_]{3,16}$/.test(handle.trim())

  const save = async () => {
    setBusy(true)
    setError(null)
    try { onDone(await claimHandle(handle.trim())) } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }

  return (
    <Shell right={<button onClick={() => signOutEverywhere()} className="eyebrow rounded-full bg-walnut-2 px-3 py-1.5 text-sand hover:text-cream">Sign out</button>}>
      <Hero eyebrow="One more thing" title="Pick a player name" sub="Friends find you by it, so keep it short." />
      <form className={card} onSubmit={e => { e.preventDefault(); if (ok) save() }}>
        <input value={handle} onChange={e => setHandle(e.target.value)} maxLength={16} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="e.g. Joanie" aria-label="Player name" className={input} />
        <p className="mt-2 text-[12px] text-muted">3–16 letters, numbers or _. You can’t change it later.</p>
        <button disabled={busy || !ok} className={`${primary} mt-3`}>That’s me →</button>
        <Problem text={error} />
      </form>
    </Shell>
  )
}

// ---------------------------------------------------------------------------

function Lobby({ me, name, onOpen, onSignOut }: { me: string; name: PlayerName; onOpen: (id: string) => void; onSignOut: () => void }) {
  const [games, setGames] = useState<Game[] | null>(null)
  const [wake, setWake] = useState(0)

  // Phones drop the socket when they sleep: start over with a fresh list when the tab comes back.
  useEffect(() => {
    const onWake = () => document.visibilityState === 'visible' && setWake(n => n + 1)
    document.addEventListener('visibilitychange', onWake)
    return () => document.removeEventListener('visibilitychange', onWake)
  }, [])

  useEffect(() => {
    const sub = client.models.Game.observeQuery().subscribe({
      next: ({ items }) => setGames([...items]),
      error: e => console.warn('games subscription', e),
    })
    return () => sub.unsubscribe()
  }, [wake])

  const myTurn = (g: Game) => g.status === 'playing' && !!g.turn && sameUser(g.turn, me)
  const rank = (g: Game) => (myTurn(g) ? 0 : g.status === 'playing' ? 1 : 2)
  const sorted = games ? [...games].sort((a, b) => rank(a) - rank(b) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')) : null

  return (
    <Shell right={<button onClick={onSignOut} className="eyebrow rounded-full bg-walnut-2 px-3 py-1.5 text-sand hover:text-cream">Sign out</button>}>
      <Hero eyebrow={`You’re ${name.handle}`} title="Your games" sub="Friends can start a game with you by your player name." />

      <NewGame onStarted={g => onOpen(g.id)} />

      <section className="mt-3 space-y-2">
        {sorted === null && <p className="py-6 text-center text-sand">Shuffling…</p>}
        {sorted?.length === 0 && <p className="py-6 text-center text-[14px] text-muted">No games yet. Start one above.</p>}
        {sorted?.map(g => <GameRow key={g.id} game={g} me={me} onOpen={() => onOpen(g.id)} />)}
      </section>
    </Shell>
  )
}

function GameRow({ game, me, onOpen }: { game: Game; me: string; onOpen: () => void }) {
  const s = parseState(game)
  const seat = game.playerIds.findIndex(id => sameUser(id, me))
  const them = s.players.find((_, i) => i !== seat)
  const mine = s.players[seat]
  if (!them || !mine) return null
  const status =
    game.status === 'over' ? (s.winner === seat ? 'You won' : `${s.players[s.winner ?? 0].name} won`)
    : seat === s.current ? 'Your turn'
    : `${s.players[s.current].name}’s turn`
  const hot = game.status === 'playing' && seat === s.current
  return (
    <button onClick={onOpen} className={`fade-up flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors ${hot ? 'glow-active bg-walnut-3' : 'bg-walnut-2/80 hover:bg-walnut-3'}`}>
      <Avatar player={them} size={36} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{them.name}</span>
        <span className={`block text-[13px] ${hot ? 'text-brass-bright' : 'text-muted'}`}>{status}</span>
      </span>
      <span className="num text-right font-display text-[17px] font-semibold">
        {mine.score.toLocaleString()} <span className="text-muted">–</span> {them.score.toLocaleString()}
      </span>
    </button>
  )
}

function NewGame({ onStarted }: { onStarted: (g: Game) => void }) {
  const [opponent, setOpponent] = useState('')
  const [target, setTarget] = useState(DEFAULT_SETTINGS.target)
  const [opening, setOpening] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = async () => {
    setBusy(true)
    setError(null)
    try { onStarted(await newGame(opponent.trim(), target, opening ? 500 : 0)) } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }

  return (
    <form className={card} onSubmit={e => { e.preventDefault(); if (opponent.trim()) start() }}>
      <p className="eyebrow mb-3 text-muted">New game</p>
      <input value={opponent} onChange={e => setOpponent(e.target.value)} maxLength={16} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Their player name" aria-label="Their player name" className={input} />
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="eyebrow whitespace-nowrap text-muted">Play to</p>
        <div className="flex rounded-full bg-walnut-2 p-1">
          {TARGETS.map(t => (
            <button type="button" key={t} onClick={() => setTarget(t)} className={`num rounded-full px-2.5 py-1.5 text-[13px] font-semibold transition-colors min-[380px]:px-3 ${target === t ? 'bg-cream text-walnut' : 'text-sand'}`}>
              {t.toLocaleString()}
            </button>
          ))}
        </div>
      </div>
      <label className="mt-3 flex cursor-pointer items-center justify-between gap-3">
        <span>
          <span className="block text-[15px] font-medium">Opening 500</span>
          <span className="block text-[12px] text-muted">Need 500 in one turn to get on the board</span>
        </span>
        <input type="checkbox" checked={opening} onChange={e => setOpening(e.target.checked)} className="peer sr-only" />
        <span className="relative h-7 w-12 flex-none rounded-full bg-walnut-3 transition-colors peer-checked:bg-felt peer-focus-visible:ring-2 peer-focus-visible:ring-brass after:absolute after:top-1 after:left-1 after:h-5 after:w-5 after:rounded-full after:bg-sand after:transition-transform peer-checked:after:translate-x-5 peer-checked:after:bg-cream" />
      </label>
      <button disabled={busy || !opponent.trim()} className={`${primary} mt-4`}>Deal them in →</button>
      <Problem text={error} />
    </form>
  )
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
