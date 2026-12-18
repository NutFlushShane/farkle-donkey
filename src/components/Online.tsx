'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Hub } from 'aws-amplify/utils'
import { DEFAULT_SETTINGS } from '@/lib/game'
import {
  claimHandle, client, confirmEmailCode, currentUserId, hiddenFor, hideGame, markSeen, myPlayerName, myTurn, newGame,
  parseState, sameUser, sendEmailCode, setBadge, signInWithGoogle, signOutEverywhere, type Game, type PlayerName,
} from '@/lib/online'
import { disablePush, enablePush, pushState, refreshPush, type PushState } from '@/lib/push'
import { buzz, sfx } from '@/lib/sfx'
import { KEYS, useStored, writeStored } from '@/lib/storage'
import OnlineGame from './OnlineGame'
import { Avatar, Credit, HouseRules, Page, Sheet, card, field as input, pill, primary } from './ui'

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

const HOME = { label: 'Home', href: '/' }

function Hero({ eyebrow, title, sub }: { eyebrow: string; title: string; sub: string }) {
  return (
    <section className="fade-up mt-6 mb-6">
      <p className="eyebrow mb-2 text-brass">{eyebrow}</p>
      <h1 className="font-display text-[44px] leading-none font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 font-display text-lg text-sand italic">{sub}</p>
    </section>
  )
}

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
    <Page back={HOME}>
      <Hero eyebrow="Play online" title="Play a friend" sub="Each on your own phone. Take your turn whenever." />

      <ol className="fade-up mb-4 grid grid-cols-3 gap-2 text-center text-[12px] leading-snug text-sand">
        {['Sign in', 'Pick a player name', 'Start a game with theirs'].map((t, i) => (
          <li key={t} className="rounded-2xl bg-walnut-2/70 px-2 py-2.5">
            <span className="num mb-1 block font-display text-[18px] font-semibold text-brass-bright">{i + 1}</span>
            {t}
          </li>
        ))}
      </ol>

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
        No password. We keep your player name and games so you can play across devices.{' '}
        <a href="https://prosperdonkey.com/privacy/#games" className="underline decoration-sand/30 underline-offset-2 hover:text-cream">Privacy</a>
      </p>
    </Page>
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
    <Page back={HOME} right={<button onClick={() => signOutEverywhere()} className={pill}>Sign out</button>}>
      <Hero eyebrow="One more thing" title="Pick a player name" sub="Friends find you by it, so keep it short." />
      <form className={card} onSubmit={e => { e.preventDefault(); if (ok) save() }}>
        <input value={handle} onChange={e => setHandle(e.target.value)} maxLength={16} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="e.g. Joanie" aria-label="Player name" className={input} />
        <p className="mt-2 text-[12px] text-muted">3–16 letters, numbers or _. You can’t change it later.</p>
        <button disabled={busy || !ok} className={`${primary} mt-3`}>That’s me →</button>
        <Problem text={error} />
      </form>
    </Page>
  )
}

// ---------------------------------------------------------------------------

function Lobby({ me, name, onOpen, onSignOut }: { me: string; name: PlayerName; onOpen: (id: string) => void; onSignOut: () => void }) {
  const [games, setGames] = useState<Game[] | null>(null)
  const [wake, setWake] = useState(0)
  const [creating, setCreating] = useState<string | null>(null) // opponent to prefill, '' for none
  const [account, setAccount] = useState(false)
  const [gone, setGone] = useState<string[]>([]) // removed here, before the server says so

  // Phones drop the socket when they sleep: start over with a fresh list when the tab comes back.
  useEffect(() => {
    const onWake = () => document.visibilityState === 'visible' && setWake(n => n + 1)
    document.addEventListener('visibilitychange', onWake)
    return () => document.removeEventListener('visibilitychange', onWake)
  }, [])

  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined
    const sub = client.models.Game.observeQuery().subscribe({
      next: ({ items }) => setGames([...items]),
      // The live list dropped: start it again in a moment.
      error: e => {
        console.warn('games subscription', e)
        retry = setTimeout(() => setWake(n => n + 1), 3_000)
      },
    })
    return () => {
      clearTimeout(retry)
      sub.unsubscribe()
    }
  }, [wake])

  const shown = useMemo(
    () => (games ?? []).filter(g => !hiddenFor(g, me) && !gone.includes(g.id)).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
    [games, me, gone],
  )
  const yours = shown.filter(g => myTurn(g, me))
  const theirs = shown.filter(g => g.status === 'playing' && !myTurn(g, me))
  const done = shown.filter(g => g.status !== 'playing')

  // People I've played, most recent first: one tap to start another.
  const opponents = useMemo(() => {
    const seen = new Set<string>()
    for (const g of shown) {
      const i = g.playerIds.findIndex(id => !sameUser(id, me))
      if (i >= 0 && g.handles[i]) seen.add(g.handles[i] as string)
    }
    return [...seen].slice(0, 6)
  }, [shown, me])

  useTurnAlerts(games === null ? null : yours.map(g => g.id))
  const push = usePush()

  const remove = async (g: Game) => {
    setGone(ids => [...ids, g.id])
    try { await hideGame(g.id) } catch { setGone(ids => ids.filter(id => id !== g.id)) }
  }

  return (
    <Page
      back={HOME}
      right={
        <button onClick={() => setAccount(true)} className="flex items-center gap-2 rounded-full bg-walnut-2 py-1 pr-3 pl-1 text-[14px] font-semibold text-sand hover:text-cream" aria-label={`Signed in as ${name.handle}`}>
          <Avatar player={{ name: name.handle, bot: null }} size={26} />
          {name.handle}
        </button>
      }
    >
      <Hero eyebrow="Play online" title="Your games" sub={yours.length ? `${yours.length === 1 ? 'One game is' : `${yours.length} games are`} waiting on you.` : 'Take your turn whenever. They’ll see it live.'} />

      <button onClick={() => setCreating('')} className={`${primary} fade-up flex items-center justify-center gap-2`}>
        <span className="text-2xl leading-none">+</span> New game
      </button>

      <AlertsCard push={push} />

      {games === null ? (
        <p className="py-10 text-center text-sand">Shuffling…</p>
      ) : shown.length === 0 ? (
        <Empty name={name.handle} />
      ) : (
        <>
          <Section title="Your turn" games={yours} me={me} onOpen={onOpen} />
          <Section title="Their turn" games={theirs} me={me} onOpen={onOpen} />
          <Section title="Finished" games={done} me={me} onOpen={onOpen} onRemove={remove} onRematch={opp => setCreating(opp)} />
          <Invite name={name.handle} className="mt-8" />
        </>
      )}

      <div className="flex-1" />
      <div className="mt-8"><Credit /></div>

      <Sheet open={creating !== null} onClose={() => setCreating(null)} title="New game">
        {creating !== null && <NewGame key={creating} prefill={creating} opponents={opponents} onStarted={g => { setCreating(null); onOpen(g.id) }} />}
      </Sheet>

      <Sheet open={account} onClose={() => setAccount(false)} title={name.handle}>
        <p className="mb-4 text-[14px] text-sand">Friends start games with you by this name.</p>
        <Invite name={name.handle} />
        <AlertsRow push={push} />
        <button onClick={async () => { setAccount(false); await disablePush().catch(() => {}); onSignOut() }} className="mt-3 h-12 w-full rounded-2xl bg-walnut-2 font-semibold text-sand hover:text-cream">Sign out</button>
      </Sheet>
    </Page>
  )
}

// Games newly waiting on me while the list is open: chime and buzz. The count goes in the tab title and app badge.
function useTurnAlerts(ids: string[] | null) {
  const known = useRef<Set<string> | null>(null)
  const key = ids?.join() ?? null
  useEffect(() => {
    if (ids === null) return
    const fresh = !!known.current && ids.some(id => !known.current!.has(id))
    if (fresh) {
      sfx.turn()
      buzz([40, 60, 40])
    }
    markSeen(fresh) // the list is in front of me: no push needed
    known.current = new Set(ids)
    document.title = ids.length ? `(${ids.length}) Your turn · Farkle` : 'Farkle — Prosper Donkey'
    setBadge(ids.length)
    // ids is a fresh array each render; key is what changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => {
    const onWake = () => markSeen()
    document.addEventListener('visibilitychange', onWake)
    return () => {
      document.removeEventListener('visibilitychange', onWake)
      document.title = 'Farkle — Prosper Donkey'
    }
  }, [])
}

// ---------------------------------------------------------------------------
// Turn alerts (push notifications)

type Push = { state: PushState; busy: boolean; error: string | null; on: () => void; off: () => void }

function usePush(): Push {
  const [state, setState] = useState<PushState>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    pushState().then(setState).catch(() => setState('unsupported'))
    void refreshPush()
  }, [])
  const run = (f: () => Promise<PushState>) => async () => {
    setBusy(true)
    setError(null)
    try { setState(await f()) } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  return { state, busy, error, on: run(enablePush), off: run(disablePush) }
}

const SHARE_ICON = (
  <svg viewBox="0 0 24 24" className="mx-0.5 inline h-4 w-4 align-[-3px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Share">
    <path d="M12 3v12" /><path d="m7 8 5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
  </svg>
)

function InstallSteps() {
  return <>On iPhone, add Farkle to your Home Screen first: tap {SHARE_ICON} then <b className="text-cream">Add to Home Screen</b>, and open Farkle from there.</>
}

// Asks once, near the top of the list, until it's on or waved off.
function AlertsCard({ push }: { push: Push }) {
  const waved = useStored(KEYS.alertsAsked) === '1'
  if (waved || (push.state !== 'off' && push.state !== 'install')) return null
  return (
    <section className="fade-up mt-3 flex items-start gap-3 rounded-3xl bg-felt/40 p-4 ring-1 ring-brass/25">
      <BellIcon />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Get a nudge when it’s your turn</p>
        <p className="mt-0.5 text-[13px] leading-snug text-sand">
          {push.state === 'install' ? <InstallSteps /> : 'A notification when the dice come back to you and you’re not looking.'}
        </p>
        <div className="mt-3 flex items-center gap-2">
          {push.state === 'off' && (
            <button onClick={push.on} disabled={push.busy} className="rounded-full bg-cream px-4 py-2 text-[14px] font-semibold text-walnut disabled:opacity-50">Turn on alerts</button>
          )}
          <button onClick={() => writeStored(KEYS.alertsAsked, '1')} className="rounded-full px-3 py-2 text-[14px] font-medium text-sand hover:text-cream">Not now</button>
        </div>
        <Problem text={push.error} />
      </div>
    </section>
  )
}

function AlertsRow({ push }: { push: Push }) {
  const note: Record<PushState, React.ReactNode> = {
    loading: '…',
    on: 'On for this device.',
    off: 'Off for this device.',
    install: <InstallSteps />,
    denied: 'Blocked in this browser’s settings. Allow notifications for this site to turn them on.',
    unsupported: 'This browser can’t show notifications.',
  }
  return (
    <div className="mt-3 flex items-center gap-3 rounded-2xl bg-walnut-2 px-4 py-3">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Turn alerts</span>
        <span className="block text-[13px] leading-snug text-muted">{note[push.state]}</span>
        <Problem text={push.error} />
      </span>
      {(push.state === 'on' || push.state === 'off') && (
        <button onClick={push.state === 'on' ? push.off : push.on} disabled={push.busy} className={`flex-none rounded-full px-3.5 py-1.5 text-[13px] font-semibold disabled:opacity-50 ${push.state === 'on' ? 'bg-walnut-3 text-sand' : 'bg-cream text-walnut'}`}>
          {push.state === 'on' ? 'Turn off' : 'Turn on'}
        </button>
      )}
    </div>
  )
}

function BellIcon() {
  return (
    <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-felt text-brass-bright ring-1 ring-brass/40">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
    </span>
  )
}

function Section({ title, games, me, onOpen, onRemove, onRematch }: {
  title: string
  games: Game[]
  me: string
  onOpen: (id: string) => void
  onRemove?: (g: Game) => void
  onRematch?: (opponent: string) => void
}) {
  if (!games.length) return null
  return (
    <section className="fade-up mt-6">
      <h2 className="eyebrow mb-2 flex items-center gap-2 text-muted">
        {title}
        <span className="num rounded-full bg-walnut-2 px-1.5 py-px text-sand">{games.length}</span>
      </h2>
      <div className="space-y-2">
        {games.map(g => <GameRow key={g.id} game={g} me={me} onOpen={() => onOpen(g.id)} onRemove={onRemove && (() => onRemove(g))} onRematch={onRematch} />)}
      </div>
    </section>
  )
}

function GameRow({ game, me, onOpen, onRemove, onRematch }: { game: Game; me: string; onOpen: () => void; onRemove?: () => void; onRematch?: (opponent: string) => void }) {
  const s = parseState(game)
  const seat = game.playerIds.findIndex(id => sameUser(id, me))
  const them = s.players.find((_, i) => i !== seat)
  const mine = s.players[seat]
  if (!them || !mine) return null
  const over = game.status !== 'playing'
  const hot = !over && seat === s.current
  const status =
    over ? (s.winner === seat ? 'You won' : `${s.players[s.winner ?? 0].name} won`)
    : hot ? 'Your turn'
    : `${s.players[s.current].name}’s turn`
  return (
    <div className={`flex items-center rounded-2xl transition-colors ${hot ? 'glow-active bg-walnut-3' : 'bg-walnut-2/80 hover:bg-walnut-3'}`}>
      <button onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left">
        <Avatar player={them} size={38} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{them.name}</span>
          <span className={`block text-[13px] ${hot ? 'font-semibold text-brass-bright' : over && s.winner === seat ? 'text-sand' : 'text-muted'}`}>
            {status}
            <span className="font-normal text-muted"> · {ago(game.updatedAt)}</span>
          </span>
        </span>
        <span className="num text-right font-display text-[17px] font-semibold whitespace-nowrap">
          {mine.score.toLocaleString()} <span className="text-muted">–</span> {them.score.toLocaleString()}
        </span>
      </button>
      {over && (
        <span className="flex flex-none items-center pr-2">
          {onRematch && <button onClick={() => onRematch(them.name)} className="rounded-full px-2 py-2 text-[12px] font-semibold text-brass hover:text-brass-bright" aria-label={`New game with ${them.name}`}>Again</button>}
          {onRemove && <button onClick={onRemove} className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-walnut-3 hover:text-cream" aria-label={`Remove the game with ${them.name}`} title="Remove">✕</button>}
        </span>
      )}
    </div>
  )
}

function ago(iso?: string | null) {
  if (!iso) return ''
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000))
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.round(h / 24)
  return d < 7 ? `${d}d ago` : new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function Empty({ name }: { name: string }) {
  return (
    <section className={`${card} mt-6 text-center`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/donk-phone.webp" alt="" className="mx-auto h-28 w-auto" />
      <p className="mt-3 font-display text-xl font-semibold">No games yet</p>
      <p className="mt-1 mb-4 text-[14px] text-sand">Start one with a friend’s player name, or send them yours: <b className="text-cream">{name}</b></p>
      <Invite name={name} />
    </section>
  )
}

function Invite({ name, className = '' }: { name: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  const url = `${location.origin}/online/`
  const text = `Play Farkle with me! My player name is ${name}.`
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Farkle', text, url })
      else {
        await navigator.clipboard.writeText(`${text} ${url}`)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }
    } catch {
      // closed the share sheet
    }
  }
  return (
    <button onClick={share} className={`flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold text-sand ring-1 ring-sand/20 hover:text-cream hover:ring-sand/40 ${className}`}>
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 3v12" /><path d="m7 8 5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
      </svg>
      {copied ? 'Invite copied' : 'Invite a friend'}
    </button>
  )
}

function NewGame({ prefill, opponents, onStarted }: { prefill: string; opponents: string[]; onStarted: (g: Game) => void }) {
  const [opponent, setOpponent] = useState(prefill)
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = async () => {
    setBusy(true)
    setError(null)
    try { onStarted(await newGame(opponent.trim(), settings.target, settings.openingMin)) } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={e => { e.preventDefault(); if (opponent.trim()) start() }}>
      <label className="eyebrow mb-2 block text-muted" htmlFor="opponent">Who are you playing?</label>
      <input id="opponent" value={opponent} onChange={e => setOpponent(e.target.value)} maxLength={16} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Their player name" aria-label="Their player name" className={input} />
      {opponents.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {opponents.map(o => (
            <button type="button" key={o} onClick={() => setOpponent(o)} className={`flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-[14px] font-medium transition-colors ${opponent.toLowerCase() === o.toLowerCase() ? 'bg-cream text-walnut' : 'bg-walnut-2 text-sand hover:text-cream'}`}>
              <Avatar player={{ name: o, bot: null }} size={22} />
              {o}
            </button>
          ))}
        </div>
      )}
      <HouseRules settings={settings} onChange={setSettings} className="mt-5 rounded-2xl bg-walnut-2/60 p-3.5" />
      <button disabled={busy || !opponent.trim()} className={`${primary} mt-5`}>Deal them in →</button>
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
