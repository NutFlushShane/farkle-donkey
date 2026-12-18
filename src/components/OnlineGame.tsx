'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { reducer, type Action, type GameState } from '@/lib/game'
import { client, fetchGame, markSeen, parseState, sameUser, sendMove, type Game, type MoveAction } from '@/lib/online'
import { buzz, setMuted, sfx } from '@/lib/sfx'
import { KEYS, useStored, writeStored } from '@/lib/storage'
import Board, { Btn } from './Board'
import { GameOver } from './Screens'
import { MenuItem, RulesSheet, Sheet } from './ui'
import { useTableFx } from './useTableFx'

const newer = (a: Game | null | undefined, b: Game | null | undefined) => (!b ? a : !a || b.version >= a.version ? b : a)

// One online game: loads it, listens for the other player's moves, and sends ours.
export default function OnlineGame({ id, me, onBack }: { id: string; me: string; onBack: () => void }) {
  const [game, setGame] = useState<Game | null | undefined>(undefined)
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    let alive = true
    const load = () =>
      fetchGame(id)
        .then(g => alive && setGame(prev => newer(prev, g) ?? null))
        .catch(() => alive && setGame(prev => prev ?? null))
        .finally(() => alive && setSyncing(false))
    load()
    // If the live feed drops (a bad network, or AppSync having a bad day), reconnect and catch up.
    let sub: { unsubscribe: () => void } | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    const listen = () => {
      sub = client.models.Game.onUpdate({ filter: { id: { eq: id } } }).subscribe({
        next: g => setGame(prev => newer(prev, g)),
        error: e => {
          console.warn('game subscription', e)
          retry = setTimeout(() => alive && (listen(), load()), 3_000)
        },
      })
    }
    listen()
    // Phones drop the socket when they sleep: catch up when the app comes back, and hold the buttons until
    // we have, so a tap doesn't go out against the table as it was before the phone slept.
    const wake = () => {
      if (document.visibilityState !== 'visible') return
      setSyncing(true)
      load()
    }
    document.addEventListener('visibilitychange', wake)
    addEventListener('pageshow', wake)
    addEventListener('online', wake)
    return () => {
      alive = false
      clearTimeout(retry)
      sub?.unsubscribe()
      document.removeEventListener('visibilitychange', wake)
      removeEventListener('pageshow', wake)
      removeEventListener('online', wake)
    }
  }, [id])

  if (game === undefined) return <p className="grid min-h-dvh place-items-center text-sand">Pulling up a chair…</p>
  if (game === null)
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sand">That game isn’t here, or isn’t yours.</p>
        <div className="flex w-full"><Btn tone="leather" onClick={onBack}>Back to games</Btn></div>
      </div>
    )
  return <Table key={game.id} game={game} me={me} syncing={syncing} onGame={g => setGame(prev => newer(prev, g))} onBack={onBack} />
}

// The game's own answers ("Not your turn") are worth showing as they are; a timeout or network failure isn't.
const friendly = (e: unknown) => {
  const m = (e as Error)?.message ?? ''
  return !m || /timed out|timeout|network|fetch|failed|unhandled|lambda|connection/i.test(m) ? 'The table is slow right now. Try again.' : m
}

const FARKLE_HOLD_MS = 1600 // how long a farkle stays on the table, after the dice land, before the dice pass

function Table({ game, me, syncing, onGame, onBack }: { game: Game; me: string; syncing: boolean; onGame: (g: Game) => void; onBack: () => void }) {
  const server = useMemo(() => parseState(game), [game])
  // Picking dice is local until we roll or bank; a newer version from the server replaces it.
  const [local, setLocal] = useState<{ version: number; state: GameState } | null>(null)

  // A farkle has already passed the dice on the server. Show the farkled roll first, then move on.
  // Replayed if it happened while this table was open, or just now; not for an old farkle.
  const [opened] = useState(() => ({ version: game.version, at: Date.now() }))
  const [passed, setPassed] = useState<number | null>(null)
  const farkle = useMemo(() => (game.farkle ? ((typeof game.farkle === 'string' ? JSON.parse(game.farkle) : game.farkle) as GameState) : null), [game.farkle])
  const fresh = game.version > opened.version || opened.at - Date.parse(game.updatedAt ?? '') < 120_000
  const showFarkle = !!farkle && fresh && passed !== game.version

  const state = showFarkle ? farkle : local?.version === game.version ? local.state : server
  const { settling, rollMs } = useTableFx(state)

  useEffect(() => {
    if (!showFarkle || settling) return
    const t = setTimeout(() => setPassed(game.version), FARKLE_HOLD_MS)
    return () => clearTimeout(t)
  }, [showFarkle, settling, game.version])

  const muted = useStored(KEYS.muted) === '1'
  useEffect(() => setMuted(muted), [muted])
  const [rulesOpen, setRulesOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmResign, setConfirmResign] = useState(false)

  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const seat = game.playerIds.findIndex(id => sameUser(id, me))
  const remote = state.phase === 'playing' && state.current !== seat
  const mine = state.phase === 'playing' && !remote

  // The dice just came back to me: chime, buzz, and say so in the tab.
  const wasMine = useRef(mine)
  useEffect(() => {
    if (mine && !wasMine.current) {
      sfx.turn()
      buzz([40, 60, 40])
    }
    wasMine.current = mine
    document.title = mine ? 'Your turn · Farkle' : 'Farkle — Prosper Donkey'
    markSeen(mine) // in front of me: no push needed
  }, [mine])
  useEffect(() => {
    const onWake = () => markSeen()
    document.addEventListener('visibilitychange', onWake)
    return () => document.removeEventListener('visibilitychange', onWake)
  }, [])
  useEffect(() => () => { document.title = 'Farkle — Prosper Donkey' }, [])

  const send = async (action: MoveAction, keep: number[] = []) => {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      // If the table had moved on without us, this is the table as it is now: the move wasn't made.
      onGame(await sendMove(game, action, keep))
    } catch (e) {
      // A slow or dropped connection can lose the answer but not the move: look before saying it failed.
      const now = await fetchGame(game.id).catch(() => null)
      if (now && now.version > game.version) onGame(now)
      else setError(friendly(e))
    } finally {
      setPending(false)
    }
  }

  const keep = () => state.dice.filter(d => d.status === 'selected').map(d => d.id)

  // A farkle from before the server passed the dice itself: pass them the same way.
  const stuck = !showFarkle && mine && state.turnPhase === 'farkled' && !settling && !pending && !syncing
  useEffect(() => {
    if (!stuck) return
    const t = setTimeout(() => send('end'), FARKLE_HOLD_MS)
    return () => clearTimeout(t)
    // send is a fresh function each render; stuck is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stuck])

  const dispatch = (a: Action) => {
    if (a.type === 'TOGGLE' || a.type === 'SELECT') setLocal({ version: game.version, state: reducer(state, a) })
    else if (a.type === 'BANK') send('bank', keep())
    else if (a.type === 'END_TURN') {
      if (showFarkle) setPassed(game.version) // the dice have already passed: done watching
      else send('end') // a farkle from before the dice passed themselves
    }
  }

  const roll = () => {
    sfx.unlock()
    buzz(15)
    send('roll', keep())
  }

  const toggleMute = () => {
    sfx.unlock()
    writeStored(KEYS.muted, muted ? null : '1')
  }
  const closeMenu = () => {
    setMenuOpen(false)
    setConfirmResign(false)
  }

  return (
    <>
      {state.phase === 'playing' && (
        <Board
          state={state}
          dispatch={dispatch}
          settling={settling || pending || syncing}
          rollMs={rollMs}
          muted={muted}
          onToggleMute={toggleMute}
          onRules={() => setRulesOpen(true)}
          onMenu={() => setMenuOpen(true)}
          onRoll={roll}
          remote={remote}
          you={seat}
          back={{ label: 'Your games', onClick: onBack }}
        />
      )}
      {state.phase === 'over' && <GameOver state={state} onRematch={() => send('rematch')} onNewTable={onBack} newLabel="Your games" onHome={onBack} you={seat} />}

      {error && (
        <button onClick={() => setError(null)} className="fade-up fixed inset-x-4 bottom-24 z-40 mx-auto max-w-sm rounded-2xl bg-rust px-4 py-3 text-center text-[14px] font-medium text-cream shadow-xl">
          {error}
        </button>
      )}

      <RulesSheet open={rulesOpen} onClose={() => setRulesOpen(false)} settings={state.settings} />

      <Sheet open={menuOpen} onClose={closeMenu} title="Table">
        <div className="space-y-2">
          <MenuItem onClick={onBack} title="Your games" sub="Back to the list. This game waits for you." />
          <MenuItem onClick={() => { closeMenu(); setRulesOpen(true) }} title="How to play" sub="Scoring and rules" />
          {state.phase === 'playing' &&
            (confirmResign ? (
              <MenuItem tone="rust" onClick={() => { closeMenu(); send('resign') }} title="Yes, resign" sub="They win. You can’t undo this." />
            ) : (
              <MenuItem onClick={() => setConfirmResign(true)} title="Resign" sub="End the game. They win." />
            ))}
        </div>
      </Sheet>
    </>
  )
}
