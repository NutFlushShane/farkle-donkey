import type { Metadata } from 'next'
import OnlineClient from './OnlineClient'

export const metadata: Metadata = {
  title: 'Play a friend — Farkle',
  description: 'Play Farkle with a friend, each on your own phone. Take your turn whenever.',
}

export default function OnlinePage() {
  return <OnlineClient />
}
