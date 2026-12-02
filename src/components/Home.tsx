'use client'

import { useEffect, useState } from 'react'
import type { GameState } from '@/lib/game'
import { maybeSignedIn } from '@/lib/storage'
import type { Mode } from './Setup'
import { Avatar, Chevron, Credit, Page, pill } from './ui'

// The front door: carry on, or pick how to play.
export default function Home({ saved, onContinue, onMode, onRules }: { saved: GameState | null; onContinue: () => void; onMode: (m: Mode) => void; onRules: () => void }) {
  const waiting = useGamesWaiting()

  return (
    <Page right={<button onClick={onRules} className={pill}>How to play</button>}>
      <section className="relative mt-2 flex min-h-[200px] items-end justify-between">
        <div className="fade-up relative z-10 pb-6">
          <p className="eyebrow mb-2 text-brass">A game of nerve</p>
          <h1 className="font-display text-[clamp(52px,17vw,68px)] leading-none font-semibold tracking-tight">Farkle</h1>
          <p className="mt-2 font-display text-lg text-sand italic">Roll the dice.<br />Press your luck.</p>
        </div>
        <div className="pointer-events-none absolute -right-4 bottom-0 h-[200px] w-[min(176px,44vw)]">
          <div className="absolute inset-x-4 bottom-4 top-10 rounded-full bg-felt/60 blur-3xl" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/donk-aces.webp" alt="The Prosper Donkey holding pocket aces" className="donk relative h-full w-full object-contain object-bottom" data-mood="idle" />
        </div>
      </section>

      {saved && <Continue state={saved} onClick={onContinue} />}

      <p className="eyebrow fade-up mt-5 mb-2.5 text-muted" style={{ animationDelay: '60ms' }}>{saved ? 'Or start a new game' : 'How do you want to play?'}</p>
      <nav className="space-y-2.5">
        <ModeCard
          delay={80}
          onClick={() => onMode('solo')}
          art={<Avatar player={{ name: 'Donkey', bot: 'normal' }} size={48} />}
          title="vs. the Donkey"
          sub="Just you. Three levels, Burro to Ol’ Stubborn."
        />
        <ModeCard
          delay={140}
          onClick={() => onMode('pass')}
          art={<Stack />}
          title="Pass & play"
          sub="2 to 6 people sharing this phone."
        />
        <ModeCard
          delay={200}
          href="/online/"
          art={<span className="grid h-12 w-12 place-items-center rounded-full bg-felt text-cream ring-1 ring-brass/40"><Phones /></span>}
          title="Play online"
          sub="Each on your own phone. Take turns whenever."
          badge={waiting ? `${waiting} your turn` : undefined}
        />
      </nav>

      <div className="flex-1" />
      <div className="mt-8"><Credit /></div>
    </Page>
  )
}

function Continue({ state, onClick }: { state: GameState; onClick: () => void }) {
  const p = state.players[state.current]
  return (
    <button onClick={onClick} className="fade-up glow-active group block w-full rounded-3xl bg-walnut-3 p-4 text-left ring-1 ring-brass/30">
      <span className="flex items-center justify-between">
        <span className="eyebrow text-brass">Game in progress</span>
        <span className="eyebrow text-muted">to {state.settings.target.toLocaleString()}</span>
      </span>
      <span className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
        {state.players.map((pl, i) => (
          <span key={i} className="flex items-center gap-2">
            <Avatar player={pl} size={26} />
            <span className="text-[14px] text-sand">{pl.name}</span>
            <span className="num font-display text-[17px] font-semibold">{pl.score.toLocaleString()}</span>
          </span>
        ))}
      </span>
      <span className="mt-4 flex h-12 items-center justify-center rounded-2xl bg-gradient-to-b from-brass-bright to-brass text-[17px] font-bold text-walnut shadow-[0_6px_20px_rgba(217,178,111,0.3),inset_0_1px_0_rgba(255,255,255,0.6)] transition-transform group-active:scale-[0.98]">
        {p.bot || state.players.filter(x => !x.bot).length === 1 ? 'Continue →' : `Continue · ${p.name}’s turn →`}
      </span>
    </button>
  )
}

function ModeCard({ art, title, sub, badge, onClick, href, delay }: { art: React.ReactNode; title: string; sub: string; badge?: string; onClick?: () => void; href?: string; delay: number }) {
  const cls = 'fade-up flex w-full items-center gap-3.5 rounded-3xl bg-walnut/90 p-3.5 pr-3 text-left ring-1 ring-sand/10 transition-colors hover:bg-walnut-2 active:scale-[0.99]'
  const inner = (
    <>
      <span className="flex-none">{art}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="font-display text-[21px] leading-tight font-semibold">{title}</span>
          {badge && <span className="eyebrow animate-pulse rounded-full bg-brass px-2 py-0.5 text-walnut">{badge}</span>}
        </span>
        <span className="mt-0.5 block text-[13px] leading-snug text-muted">{sub}</span>
      </span>
      <Chevron className="h-5 w-5 flex-none rotate-180 text-sand" />
    </>
  )
  return href ? (
    <a href={href} className={cls} style={{ animationDelay: `${delay}ms` }}>{inner}</a>
  ) : (
    <button onClick={onClick} className={cls} style={{ animationDelay: `${delay}ms` }}>{inner}</button>
  )
}

function Stack() {
  return (
    <span className="relative block h-12 w-12">
      <span className="absolute top-0 left-0 grid h-8 w-8 place-items-center rounded-full bg-leather font-display text-[15px] font-semibold text-cream ring-2 ring-walnut">A</span>
      <span className="absolute right-0 bottom-0 grid h-8 w-8 place-items-center rounded-full bg-felt font-display text-[15px] font-semibold text-cream ring-2 ring-walnut">B</span>
    </span>
  )
}

function Phones() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2.5" y="5" width="8" height="14" rx="1.8" />
      <rect x="13.5" y="5" width="8" height="14" rx="1.8" />
      <path d="M6.5 16h0M17.5 16h0" strokeWidth="2.4" />
    </svg>
  )
}

// Online games waiting on me, for the badge. Loads the online code only for someone signed in.
function useGamesWaiting() {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!maybeSignedIn()) return
    let alive = true
    const check = () =>
      import('@/lib/online')
        .then(m => m.gamesWaiting().then(count => { if (alive) { setN(count); m.setBadge(count) } }))
        .catch(() => {})
    check()
    const wake = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', wake)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', wake)
    }
  }, [])
  return n
}
