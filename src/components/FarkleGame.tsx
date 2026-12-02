'use client'

import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { decide } from '@/lib/bot'
import { rollDice } from '@/lib/farkle'
import { initialState, reducer, type GameState } from '@/lib/game'
import { buzz, setMuted, sfx } from '@/lib/sfx'
import { KEYS, readStored, useStored, writeStored } from '@/lib/storage'
import Board from './Board'
import Home from './Home'
import { GameOver, Handoff } from './Screens'
import Setup, { type Mode } from './Setup'
import { useTableFx } from './useTableFx'
import { Credit, MenuItem, RulesSheet, Sheet } from './ui'

function track(name: string, params: Record<string, unknown>) {
  ;(window as unknown as { gtag?: (...a: unknown[]) => void }).gtag?.('event', name, params)
}

type View = 'home' | Mode | 'table'
const VIEWS: View[] = ['solo', 'pass', 'table']

// ?play= in the URL is the screen, so the back button and a reload land where you expect.
function useView() {
  const [view, setView] = useState<View>('home')
  useEffect(() => {
    const read = () => {
      const v = new URLSearchParams(location.search).get('play') as View | null
      setView(v && VIEWS.includes(v) ? v : 'home')
    }
    read()
    addEventListener('popstate', read)
    return () => removeEventListener('popstate', read)
  }, [])
  const go = useCallback((v: View, how: 'push' | 'replace' = 'push') => {
    const url = v === 'home' ? location.pathname : `?play=${v}`
    if (how === 'push') history.pushState({ farkle: true }, '', url)
    else history.replaceState(history.state, '', url)
    setView(v)
  }, [])
  // Home is always one step back: step back if we came from it, or swap this screen for it.
  const home = useCallback(() => (history.state?.farkle ? history.back() : go('home', 'replace')), [go])
  return { view, go, home }
}

const modeOf = (s: GameState): Mode => (s.players.filter(p => !p.bot).length > 1 ? 'pass' : 'solo')

export default function FarkleGame() {
  const [state, dispatch] = useReducer(reducer, initialState)
  const { settling, rollMs } = useTableFx(state)
  const { view, go, home } = useView()

  const muted = useStored(KEYS.muted) === '1'
  useEffect(() => setMuted(muted), [muted])

  const [rulesOpen, setRulesOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  // ---------------------------------------------------------------- resume a saved game
  useEffect(() => {
    try {
      const saved = JSON.parse(readStored(KEYS.game) ?? 'null') as GameState | null
      if (saved && (saved.phase === 'playing' || saved.phase === 'over') && saved.players?.length) {
        dispatch({ type: 'LOAD', state: { ...saved, event: { ...saved.event, kind: 'start' } } })
      }
    } catch {
      writeStored(KEYS.game, null)
    }
  }, [])

  // Skips the first run: on mount the state is still the blank setup, not the game being restored.
  const mounted = useRef(false)
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    writeStored(KEYS.game, state.phase === 'setup' ? null : JSON.stringify(state))
  }, [state])

  // A table link with no game behind it (reloaded after the game was cleared): go home.
  const onTable = view === 'table' && state.phase !== 'setup'
  useEffect(() => {
    if (view !== 'table' || state.phase !== 'setup') return
    const t = setTimeout(() => go('home', 'replace'), 50)
    return () => clearTimeout(t)
  }, [view, state.phase, go])

  // ---------------------------------------------------------------- the bot plays its turns
  const bot = state.phase === 'playing' ? state.players[state.current]?.bot : null
  useEffect(() => {
    if (!bot || !onTable || settling || state.handoff || menuOpen) return
    let t: ReturnType<typeof setTimeout>
    if (state.turnPhase === 'ready') {
      t = setTimeout(() => dispatch({ type: 'ROLL', values: rollDice(6) }), 900)
    } else if (state.turnPhase === 'farkled') {
      t = setTimeout(() => dispatch({ type: 'END_TURN' }), 1700)
    } else {
      const move = decide(state, bot)
      const picked = state.dice.filter(d => d.status === 'selected').map(d => d.id).sort().join()
      const ready = picked === [...move.keepIds].sort().join()
      t = setTimeout(
        () => dispatch(!ready ? { type: 'SELECT', ids: move.keepIds } : move.action === 'bank' ? { type: 'BANK' } : { type: 'ROLL', values: rollDice(6) }),
        ready ? 750 : 1000,
      )
    }
    return () => clearTimeout(t)
  }, [state, bot, onTable, settling, menuOpen])

  // ---------------------------------------------------------------- actions
  const roll = () => {
    sfx.unlock()
    buzz(15)
    dispatch({ type: 'ROLL', values: rollDice(6) })
  }

  const toggleMute = () => {
    sfx.unlock()
    writeStored(KEYS.muted, muted ? null : '1')
  }

  const closeMenu = () => setMenuOpen(false)
  // New game: back to this mode's setup. The current game stays saved until the next one starts.
  const newGame = () => go(modeOf(state), 'replace')

  return (
    <>
      {view === 'home' && (
        <Home
          saved={state.phase === 'playing' ? state : null}
          onContinue={() => { sfx.unlock(); go('table') }}
          onMode={m => go(m)}
          onRules={() => setRulesOpen(true)}
        />
      )}

      {(view === 'solo' || view === 'pass') && (
        <Setup
          key={view}
          mode={view}
          onBack={home}
          onRules={() => setRulesOpen(true)}
          onStart={table => {
            sfx.unlock()
            dispatch({ type: 'START', seats: table.seats, settings: table.settings })
            go('table', 'replace')
            track('game_start', { players: table.seats.length, bots: table.seats.filter(s => s.bot).length, target: table.settings.target })
          }}
        />
      )}

      {onTable && state.phase === 'playing' && (
        <>
          <Board
            state={state}
            dispatch={dispatch}
            settling={settling}
            rollMs={rollMs}
            muted={muted}
            onToggleMute={toggleMute}
            onRules={() => setRulesOpen(true)}
            onMenu={() => setMenuOpen(true)}
            onRoll={roll}
            back={{ label: 'Home', onClick: home }}
          />
          {state.handoff && <Handoff state={state} onReady={() => { sfx.unlock(); dispatch({ type: 'ACK_HANDOFF' }) }} />}
        </>
      )}

      {onTable && state.phase === 'over' && (
        <GameOver state={state} onRematch={() => dispatch({ type: 'REMATCH' })} onNewTable={newGame} newLabel="New game" onHome={home} />
      )}

      <RulesSheet open={rulesOpen} onClose={() => setRulesOpen(false)} settings={state.settings} />

      <Sheet open={menuOpen} onClose={closeMenu} title="Table">
        <div className="space-y-2">
          <MenuItem onClick={() => { closeMenu(); home() }} title="Home" sub="This game is saved. Pick it up any time." />
          <MenuItem onClick={() => { closeMenu(); dispatch({ type: 'REMATCH' }) }} title="Restart" sub="Same players, scores back to zero" />
          <MenuItem onClick={() => { closeMenu(); newGame() }} title="New game" sub="Change players and house rules" />
          <MenuItem onClick={() => { closeMenu(); setRulesOpen(true) }} title="How to play" sub="Scoring and rules" />
        </div>
        <div className="mt-4"><Credit /></div>
      </Sheet>
    </>
  )
}
