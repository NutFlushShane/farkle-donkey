'use client'

import { useEffect, useRef } from 'react'
import { Ears, FlatDie } from './Dice'
import type { Player, Settings } from '@/lib/game'

export type Mood = 'idle' | 'happy' | 'sad' | 'nervous' | 'think' | 'wow'

// The Prosper Donkey himself. Moods are motion: hop, droop, jitter, ponder.
export function Donkey({ mood = 'idle', className = '' }: { mood?: Mood; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img key={mood} src="/donk-head.webp" alt="" draggable={false} data-mood={mood} className={`donk select-none ${className}`} />
  )
}

export function Avatar({ player, size = 32 }: { player: Pick<Player, 'name' | 'bot'>; size?: number }) {
  if (player.bot) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src="/donk-face.webp" alt="" width={size} height={size} className="flex-none rounded-full bg-felt ring-1 ring-brass/40" />
    )
  }
  return (
    <span
      className="grid flex-none place-items-center rounded-full bg-leather font-display font-semibold text-cream ring-1 ring-sand/30"
      style={{ width: size, height: size, fontSize: size * 0.46 }}
    >
      {player.name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  )
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <Ears className="h-[1.1em] w-[1.1em] text-cream" />
      <span className="font-display font-semibold tracking-tight">Farkle</span>
    </span>
  )
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className="sheet" onClose={onClose} onClick={e => e.target === ref.current && onClose()} aria-label={title}>
      <div className="max-h-[88dvh] overflow-y-auto px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-sand/25 sm:hidden" />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-2xl font-semibold">{title}</h2>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-walnut-2 text-sand hover:text-cream" aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

const RULES: { dice: number[]; label: string; points: string }[] = [
  { dice: [1], label: 'Single 1', points: '100' },
  { dice: [5], label: 'Single 5', points: '50' },
  { dice: [1, 1, 1], label: 'Three 1s', points: '1,000' },
  { dice: [4, 4, 4], label: 'Three of a kind', points: 'face × 100' },
  { dice: [4, 4, 4, 4], label: 'Each extra die', points: 'doubles it' },
  { dice: [1, 2, 3, 4, 5, 6], label: 'Straight', points: '1,500' },
  { dice: [2, 2, 3, 3, 6, 6], label: 'Three pairs', points: '750' },
]

export function RulesSheet({ open, onClose, settings }: { open: boolean; onClose: () => void; settings: Settings }) {
  return (
    <Sheet open={open} onClose={onClose} title="How to play">
      <ol className="space-y-2.5 text-[15px] leading-snug text-parchment">
        <li><b className="text-cream">Roll</b> six dice. Tap the scoring ones to keep them.</li>
        <li><b className="text-cream">Push your luck:</b> roll what’s left, or <b className="text-cream">bank</b> your points and pass.</li>
        <li>Roll nothing that scores? <b className="text-rust">Farkle.</b> You lose the turn’s points.</li>
        <li>Score with all six? <b className="text-brass-bright">Hot dice</b>, roll all six again.</li>
        <li>First to <b className="text-cream">{settings.target.toLocaleString()}</b> triggers the final round. Everyone else gets one last turn to beat them.</li>
        {settings.openingMin > 0 && (
          <li>House rule: you need <b className="text-cream">{settings.openingMin}</b> in one turn to get on the board.</li>
        )}
      </ol>

      <p className="eyebrow mt-6 mb-2 text-muted">Scoring</p>
      <ul className="divide-y divide-sand/10 rounded-2xl bg-walnut-2/70 ring-1 ring-sand/10">
        {RULES.map(r => (
          <li key={r.label} className="flex items-center gap-3 px-3.5 py-2.5">
            <span className="flex flex-none gap-1">
              {r.dice.map((v, i) => <FlatDie key={i} value={v} size={20} />)}
            </span>
            <span className="flex-1 text-sm text-parchment">{r.label}</span>
            <span className="num font-display text-[17px] font-semibold text-brass-bright">{r.points}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[13px] text-muted">
        The ears are the 1. Tip: tap one die of a set to grab the whole set, or ask the donkey for advice.
      </p>
    </Sheet>
  )
}

// ---------------------------------------------------------------------------
// Shared bits for the screens around the table: home, setup, online.

export const card = 'fade-up rounded-3xl bg-walnut/90 p-4 ring-1 ring-sand/10'
export const field = 'w-full rounded-2xl bg-walnut-2 px-4 py-3 text-[16px] font-medium text-cream placeholder:text-muted/70 focus:ring-2 focus:ring-brass focus:outline-none'
export const primary = 'h-14 w-full rounded-2xl bg-gradient-to-b from-brass-bright to-brass text-lg font-bold text-walnut shadow-[0_8px_24px_rgba(217,178,111,0.3),inset_0_1px_0_rgba(255,255,255,0.6)] transition-transform active:scale-[0.98] disabled:opacity-40'
export const pill = 'eyebrow rounded-full bg-walnut-2 px-3 py-1.5 text-sand hover:text-cream'

export function Page({ children, back, right }: { children: React.ReactNode; back?: { label: string; onClick?: () => void; href?: string }; right?: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <header className="relative z-20 flex min-h-9 items-center justify-between gap-2">
        {back ? <BackButton {...back} /> : (
          <span className="inline-flex items-center gap-1.5 text-sand">
            <Ears className="h-4 w-4" />
            <span className="font-display text-[15px] font-semibold">Prosper Donkey</span>
          </span>
        )}
        {right}
      </header>
      {children}
    </div>
  )
}

export function BackButton({ label, onClick, href }: { label: string; onClick?: () => void; href?: string }) {
  const cls = '-ml-2 inline-flex h-9 items-center gap-0.5 rounded-full pr-3 pl-1.5 text-[15px] font-semibold text-sand transition-colors hover:bg-walnut-2 hover:text-cream'
  const inner = <><Chevron />{label}</>
  return href ? <a href={href} className={cls}>{inner}</a> : <button onClick={onClick} className={cls}>{inner}</button>
}

export function Chevron({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m15 18-6-6 6-6" />
    </svg>
  )
}

export function MenuItem({ title, sub, onClick, tone }: { title: string; sub: string; onClick: () => void; tone?: 'rust' }) {
  return (
    <button onClick={onClick} className="flex w-full items-center justify-between rounded-2xl bg-walnut-2 px-4 py-3.5 text-left transition-colors hover:bg-walnut-3">
      <span>
        <span className={`block font-semibold ${tone === 'rust' ? 'text-rust' : ''}`}>{title}</span>
        <span className="block text-[13px] text-muted">{sub}</span>
      </span>
      <span className="text-sand">→</span>
    </button>
  )
}

export const TARGETS = [2_500, 5_000, 10_000]

export function HouseRules({ settings, onChange, className = '' }: { settings: Settings; onChange: (s: Settings) => void; className?: string }) {
  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow whitespace-nowrap text-muted">Play to</p>
        <div className="flex rounded-full bg-walnut-2 p-1" role="radiogroup" aria-label="Play to">
          {TARGETS.map(t => (
            <button
              type="button"
              key={t}
              role="radio"
              aria-checked={settings.target === t}
              onClick={() => onChange({ ...settings, target: t })}
              className={`num rounded-full px-2.5 py-1.5 text-[13px] font-semibold transition-colors min-[380px]:px-3 ${settings.target === t ? 'bg-cream text-walnut' : 'text-sand'}`}
            >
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
        <input type="checkbox" checked={settings.openingMin > 0} onChange={e => onChange({ ...settings, openingMin: e.target.checked ? 500 : 0 })} className="peer sr-only" />
        <span className="relative h-7 w-12 flex-none rounded-full bg-walnut-3 transition-colors peer-checked:bg-felt peer-focus-visible:ring-2 peer-focus-visible:ring-brass after:absolute after:top-1 after:left-1 after:h-5 after:w-5 after:rounded-full after:bg-sand after:transition-transform peer-checked:after:translate-x-5 peer-checked:after:bg-cream" />
      </label>
    </div>
  )
}

export function Credit() {
  return (
    <p className="text-center text-[12px] text-muted">
      A <a href="https://prosperdonkey.com/games/farkle/" className="underline decoration-sand/30 underline-offset-2 hover:text-cream">Prosper Donkey</a> joint ·{' '}
      <a href="https://prosperdonkey.com/privacy/#games" className="underline decoration-sand/30 underline-offset-2 hover:text-cream">Privacy</a>
    </p>
  )
}
