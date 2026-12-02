'use client'

import { useState } from 'react'
import { DEFAULT_SETTINGS, type BotLevel, type SeatConfig, type Settings } from '@/lib/game'
import { KEYS, readStored, useStored, writeStored } from '@/lib/storage'
import { Avatar, HouseRules, Page, card, field, pill, primary } from './ui'

export type Mode = 'solo' | 'pass'

const LEVELS: BotLevel[] = ['easy', 'normal', 'stubborn']
export const BOT_NAMES: Record<BotLevel, string> = { easy: 'Burro', normal: 'Donkey', stubborn: 'Ol’ Stubborn' }
const LEVEL_LABEL: Record<BotLevel, string> = { easy: 'Easy', normal: 'Normal', stubborn: 'Stubborn' }
const LEVEL_BLURB: Record<BotLevel, string> = {
  easy: 'Grabs points and banks early',
  normal: 'Plays the odds, a touch careful',
  stubborn: 'Plays the odds all the way',
}

interface Table {
  seats: SeatConfig[]
  settings: Settings
}

interface Solo {
  name: string
  level: BotLevel
  settings: Settings
}

function parse<T>(raw: string | null, ok: (t: T) => boolean): T | null {
  try {
    const t = raw ? (JSON.parse(raw) as T) : null
    return t && ok(t) ? t : null
  } catch {
    return null
  }
}

const okTable = (t: Table) => Array.isArray(t.seats) && t.seats.length > 0 && !!t.settings
// The one table remembered before the two modes had their own.
const legacy = () => parse<Table>(readStored(KEYS.table), okTable)

function soloDefault(): Solo {
  const old = legacy()
  return {
    name: old?.seats.find(s => !s.bot)?.name ?? '',
    level: old?.seats.find(s => s.bot)?.bot ?? 'normal',
    settings: old?.settings ?? DEFAULT_SETTINGS,
  }
}

function passDefault(): Table {
  const old = legacy()
  if (old && old.seats.filter(s => !s.bot).length >= 2) return old
  return { seats: [{ name: old?.seats.find(s => !s.bot)?.name ?? '', bot: null }, { name: '', bot: null }], settings: old?.settings ?? DEFAULT_SETTINGS }
}

export default function Setup({ mode, onStart, onBack, onRules }: { mode: Mode; onStart: (t: Table) => void; onBack: () => void; onRules: () => void }) {
  return (
    <Page back={{ label: 'Home', onClick: onBack }} right={<button onClick={onRules} className={pill}>How to play</button>}>
      {mode === 'solo' ? <SoloSetup onStart={onStart} /> : <PassSetup onStart={onStart} />}
    </Page>
  )
}

function Title({ eyebrow, title, sub }: { eyebrow: string; title: string; sub: string }) {
  return (
    <section className="fade-up mt-5 mb-5">
      <p className="eyebrow mb-2 text-brass">{eyebrow}</p>
      <h1 className="font-display text-[40px] leading-none font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 font-display text-lg text-sand italic">{sub}</p>
    </section>
  )
}

function Deal({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <>
      <div className="flex-1" />
      <button onClick={onClick} className={`${primary} fade-up mt-5 h-15 text-xl`} style={{ animationDelay: '240ms' }}>
        {label}
      </button>
    </>
  )
}

// ---------------------------------------------------------------------------

function SoloSetup({ onStart }: { onStart: (t: Table) => void }) {
  const saved = parse<Solo>(useStored(KEYS.solo), t => !!t.level && !!t.settings)
  const [draft, setDraft] = useState<Solo | null>(null)
  const solo = draft ?? saved ?? soloDefault()
  const update = (s: Partial<Solo>) => setDraft({ ...solo, ...s })

  const start = () => {
    writeStored(KEYS.solo, JSON.stringify(solo))
    onStart({
      seats: [{ name: solo.name.trim() || 'You', bot: null }, { name: BOT_NAMES[solo.level], bot: solo.level }],
      settings: solo.settings,
    })
  }

  return (
    <>
      <Title eyebrow="Solo" title="vs. the Donkey" sub="First to the target takes the pot." />

      <section className={card}>
        <label className="eyebrow mb-2 block text-muted" htmlFor="solo-name">Your name</label>
        <input id="solo-name" value={solo.name} onChange={e => update({ name: e.target.value })} placeholder="You" maxLength={16} enterKeyHint="done" className={field} />
      </section>

      <section className={`${card} mt-3`} style={{ animationDelay: '80ms' }}>
        <p className="eyebrow mb-3 text-muted">Pick your donkey</p>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Pick your donkey">
          {LEVELS.map(level => {
            const on = solo.level === level
            return (
              <button
                key={level}
                role="radio"
                aria-checked={on}
                onClick={() => update({ level })}
                className={`flex flex-col items-center rounded-2xl px-1.5 pt-3 pb-2.5 text-center transition-all ${on ? 'bg-felt ring-2 ring-brass' : 'bg-walnut-2 ring-1 ring-sand/10 hover:bg-walnut-3'}`}
              >
                <Avatar player={{ name: BOT_NAMES[level], bot: level }} size={44} />
                <span className="mt-2 text-[14px] leading-tight font-semibold">{BOT_NAMES[level]}</span>
                <span className={`eyebrow mt-1 ${on ? 'text-brass-bright' : 'text-muted'}`}>{LEVEL_LABEL[level]}</span>
              </button>
            )
          })}
        </div>
        <p className="mt-2.5 text-center text-[13px] text-sand" aria-live="polite">{BOT_NAMES[solo.level]}: {LEVEL_BLURB[solo.level].toLowerCase()}.</p>
      </section>

      <section className={`${card} mt-3`} style={{ animationDelay: '160ms' }}>
        <HouseRules settings={solo.settings} onChange={settings => update({ settings })} />
      </section>

      <Deal onClick={start} label="Deal me in →" />
    </>
  )
}

// ---------------------------------------------------------------------------

function PassSetup({ onStart }: { onStart: (t: Table) => void }) {
  const saved = parse<Table>(useStored(KEYS.pass), okTable)
  const [draft, setDraft] = useState<Table | null>(null)
  const table = draft ?? saved ?? passDefault()
  const { seats, settings } = table

  const update = (t: Partial<Table>) => setDraft({ ...table, ...t })
  const setSeat = (i: number, seat: Partial<SeatConfig>) => update({ seats: seats.map((s, j) => (j === i ? { ...s, ...seat } : s)) })
  const cycleLevel = (i: number) => {
    const seat = seats[i]
    if (!seat.bot) return
    const level = LEVELS[(LEVELS.indexOf(seat.bot) + 1) % LEVELS.length]
    const renamed = Object.values(BOT_NAMES).includes(seat.name) ? BOT_NAMES[level] : seat.name
    setSeat(i, { bot: level, name: renamed })
  }
  const add = (bot: BotLevel | null) => update({ seats: [...seats, { name: bot ? BOT_NAMES[bot] : '', bot }] })
  const remove = (i: number) => update({ seats: seats.filter((_, j) => j !== i) })

  const start = () => {
    writeStored(KEYS.pass, JSON.stringify(table))
    let human = 0
    const named = seats.map(s => {
      if (s.bot) return s
      human++
      return { ...s, name: s.name.trim() || `Player ${human}` }
    })
    onStart({ seats: named, settings })
  }

  let humanNo = 0

  return (
    <>
      <Title eyebrow="Pass & play" title="One phone, everyone" sub="Take turns. The phone tells you who’s up." />

      <section className={card}>
        <p className="eyebrow mb-3 text-muted">At the table</p>
        <ul className="space-y-2">
          {seats.map((seat, i) => {
            const n = seat.bot ? 0 : ++humanNo
            return (
              <li key={i} className="flex items-center gap-2.5 rounded-2xl bg-walnut-2 py-1.5 pr-1.5 pl-2">
                <Avatar player={{ name: seat.name || `${n}`, bot: seat.bot }} size={34} />
                {seat.bot ? (
                  <span className="flex-1 truncate font-medium">{seat.name}</span>
                ) : (
                  <input
                    value={seat.name}
                    onChange={e => setSeat(i, { name: e.target.value })}
                    placeholder={`Player ${n}`}
                    maxLength={16}
                    enterKeyHint="done"
                    aria-label={`Player ${n} name`}
                    className="min-w-0 flex-1 bg-transparent py-1.5 text-[16px] font-medium text-cream placeholder:text-muted/70 focus:outline-none"
                  />
                )}
                {seat.bot && (
                  <button onClick={() => cycleLevel(i)} className="rounded-full bg-felt px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wide text-cream ring-1 ring-brass/30" aria-label={`Difficulty: ${LEVEL_LABEL[seat.bot]}. Tap to change.`}>
                    {LEVEL_LABEL[seat.bot]} ↻
                  </button>
                )}
                {seats.length > 2 && (
                  <button onClick={() => remove(i)} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-walnut-3 hover:text-cream" aria-label={`Remove ${seat.name || `player ${n}`}`}>
                    ✕
                  </button>
                )}
              </li>
            )
          })}
        </ul>
        {seats.length < 6 && (
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button onClick={() => add(null)} className="rounded-2xl border border-dashed border-sand/25 py-2.5 text-sm font-medium text-sand hover:border-sand/50 hover:text-cream">+ Player</button>
            <button onClick={() => add('normal')} className="rounded-2xl border border-dashed border-brass/35 py-2.5 text-sm font-medium text-brass hover:border-brass/60 hover:text-brass-bright">+ Donkey bot</button>
          </div>
        )}
        <p className="mt-2.5 text-[12px] text-muted">2 to 6 seats. Tap a bot’s level to change it.</p>
      </section>

      <section className={`${card} mt-3`} style={{ animationDelay: '120ms' }}>
        <HouseRules settings={settings} onChange={s => update({ settings: s })} />
      </section>

      <Deal onClick={start} label="Deal us in →" />
    </>
  )
}

export type { Table, Solo }
