'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { reducer, type Action, type GameState } from '@/lib/game'
import { client, fetchGame, parseState, sameUser, sendMove, type Game, type MoveAction } from '@/lib/online'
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

  useEffect(() => {
    let alive = true
    const load = () =>
      fetchGame(id)
        .then(g => alive && setGame(prev => newer(prev, g) ?? null))
        .catch(() => alive && setGame(prev => prev ?? null))
    load()
    const sub = client.models.Game.onUpdate({ filter: { id: { eq: id } } }).subscribe({
      next: g => setGame(prev => newer(prev, g)),
      error: e => console.warn('game subscription', e),
    })
    // Phones drop the socket when they sleep: catch up when the tab comes back.
    const wake = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', wake)
    return () => {
      alive = false
      sub.unsubscribe()
      document.removeEventListener('visibilitychange', wake)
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
  return <Table key={game.id} game={game} me={me} onGame={g => setGame(prev => newer(prev, g))} onBack={onBack} />
}

function Table({ game, me, onGame, onBack }: { game: Game; me: string; onGame: (g: Game) => void; onBack: () => void }) {
  const server = useMemo(() => parseState(game), [game])
  // Picking dice is local until we roll or bank; a newer version from the server replaces it.
  const [local, setLocal] = useState<{ version: number; state: GameState } | null>(null)
  const state = local?.version === game.version ? local.state : server
  const { settling, rollMs } = useTableFx(state)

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
  }, [mine])
  useEffect(() => () => { document.title = 'Farkle — Prosper Donkey' }, [])

  const send = async (action: MoveAction, keep: number[] = []) => {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      onGame(await sendMove(game, action, keep))
    } catch (e) {
      const msg = (e as Error).message
      if (msg === 'STALE') {
        const fresh = await fetchGame(game.id).catch(() => null)
        if (fresh) onGame(fresh)
      } else setError(msg || 'Couldn’t reach the table. Try again.')
    } finally {
      setPending(false)
    }
  }

  const keep = () => state.dice.filter(d => d.status === 'selected').map(d => d.id)

  const dispatch = (a: Action) => {
    if (a.type === 'TOGGLE' || a.type === 'SELECT') setLocal({ version: game.version, state: reducer(state, a) })
    else if (a.type === 'BANK') send('bank', keep())
    else if (a.type === 'END_TURN') send('end')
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
          settling={settling || pending}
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
