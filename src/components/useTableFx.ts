'use client'

import { useEffect, useRef, useState } from 'react'
import type { GameState } from '@/lib/game'
import { buzz, sfx } from '@/lib/sfx'
import { useReducedMotion } from './fx'

function track(name: string, params: Record<string, unknown>) {
  ;(window as unknown as { gtag?: (...a: unknown[]) => void }).gtag?.('event', name, params)
}

// Dice settling, sounds and haptics for whatever table is on screen, local or online.
export function useTableFx(state: GameState) {
  const reduced = useReducedMotion()
  const rollMs = reduced ? 0 : 950
  const settleMs = reduced ? 120 : rollMs + 5 * 55 + 50

  // ---------------------------------------------------------------- dice settle after each roll
  // Starts settled on whatever was rolled before this table mounted (an online game being opened).
  const [settledSeq, setSettledSeq] = useState(state.rollSeq)
  const settling = state.rollSeq > 0 && settledSeq !== state.rollSeq
  useEffect(() => {
    if (!settling) return
    const t = setTimeout(() => setSettledSeq(state.rollSeq), settleMs)
    return () => clearTimeout(t)
  }, [settling, state.rollSeq, settleMs])

  // ---------------------------------------------------------------- sound & haptics for game events
  const heard = useRef(state.event.seq)
  useEffect(() => {
    const e = state.event
    if (e.seq === heard.current) return
    heard.current = e.seq
    if (e.kind === 'bank') { sfx.bank(); buzz(30) }
    if (e.kind === 'hot') { sfx.hot(); buzz([20, 40, 20, 40, 60]) }
    if (e.kind === 'win') {
      sfx.win()
      buzz([60, 60, 120])
      track('game_over', { winner_is_bot: !!state.players[e.player].bot, players: state.players.length })
    }
  }, [state.event, state.players])

  const rolledSeq = useRef(state.rollSeq)
  useEffect(() => {
    if (state.rollSeq === rolledSeq.current) return
    rolledSeq.current = state.rollSeq
    if (state.rollSeq) sfx.roll(state.dice.filter(d => d.status !== 'held').length)
    // The roll sound belongs to the roll, nothing else.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.rollSeq])

  const farkleShown = state.turnPhase === 'farkled' && !settling
  const brayed = useRef(farkleShown)
  useEffect(() => {
    if (!farkleShown) { brayed.current = false; return }
    if (brayed.current) return
    brayed.current = true
    sfx.bray()
    buzz([80, 50, 160])
  }, [farkleShown])

  return { settling, rollMs }
}
