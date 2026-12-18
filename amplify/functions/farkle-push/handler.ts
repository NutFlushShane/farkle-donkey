import type { SQSHandler } from 'aws-lambda'
import { Amplify } from 'aws-amplify'
import { generateClient } from 'aws-amplify/data'
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime'
import { env } from '$amplify/env/farkle-push'
import { sendNotification, setVapidDetails, WebPushError } from 'web-push'
import type { Schema } from '../../data/resource'
import type { GameState } from '../../../src/lib/game'
import type { PushJob } from '../farkle-api/handler'
import { VAPID_PUBLIC_KEY } from '../../../src/lib/push-key'

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env)
Amplify.configure(resourceConfig, libraryOptions)
const client = generateClient<Schema>({ authMode: 'iam' })

// A bad or missing key is a setup problem, not a reason for SQS to retry every job for an hour: log it and drop them.
let ready = false
try {
  setVapidDetails('https://prosperdonkey.com/games/farkle/', VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY)
  ready = true
} catch (e) {
  console.error('VAPID_PRIVATE_KEY is missing or invalid: no pushes until it is set', (e as Error).message)
}

const userOf = (id: string) => id.split('::').pop() as string
const time = (iso?: string | null) => (iso ? Date.parse(iso) : 0)
const SITE = 'https://farkle.prosperdonkey.com'

export const handler: SQSHandler = async event => {
  if (!ready) return
  for (const record of event.Records) {
    const job = JSON.parse(record.body) as PushJob
    try {
      await deliver(job)
    } catch (e) {
      // One bad message shouldn't hold up the rest, and a late "your turn" isn't worth a retry.
      console.error('push', job, e)
    }
  }
}

async function deliver(job: PushJob) {
  const { data: game } = await client.models.Game.get({ id: job.gameId })
  if (!game) return
  // Still worth saying? The turn hasn't moved on, or the game is (still) over.
  if (job.kind === 'turn' && (game.status !== 'playing' || game.turn !== job.to || time(game.turnAt) !== time(job.at))) return
  if (job.kind === 'over' && game.status !== 'over') return

  const seat = game.playerIds.findIndex(id => userOf(id) === job.to)
  if (seat < 0) return
  const { data: player } = await client.models.Player.get({ handleKey: (game.handles[seat] ?? '').toLowerCase() })
  // They've had the game open since: the app told them.
  if (!player || time(player.seenAt) >= time(job.at)) return

  const { data: subs } = await client.models.PushSub.listPushSubByUserId({ userId: job.to })
  if (!subs.length) return

  const s = (typeof game.state === 'string' ? JSON.parse(game.state) : game.state) as GameState
  const them = s.players.find((_, i) => i !== seat)?.name ?? 'Your friend'
  const me = s.players[seat]
  const other = s.players.find((_, i) => i !== seat)
  const score = `${me.score.toLocaleString('en-US')} – ${(other?.score ?? 0).toLocaleString('en-US')}`
  const e = s.event
  const body =
    job.kind === 'over' ? (s.winner !== seat ? `${them} wins, ${score}. Rematch?` : e.points ? `You win, ${score}!` : `${them} resigned. You win, ${score}.`)
    : e.kind === 'bank' ? `${them} banked ${e.points.toLocaleString('en-US')}. You’re up, ${score}.`
    : e.kind === 'farkle' ? `${them} farkled${e.points ? ` and lost ${e.points.toLocaleString('en-US')}` : ''}. You’re up, ${score}.`
    : `You’re up, ${score}.`
  const payload = JSON.stringify({
    title: job.kind === 'over' ? `Game over vs ${them}` : `Your turn vs ${them}`,
    body,
    url: `${SITE}/online/?g=${game.id}`,
    tag: `farkle-${game.id}`,
  })

  await Promise.all(
    subs.map(sub =>
      sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 60 * 60 * 12, urgency: 'high', timeout: 5_000 }).catch(async err => {
        // Unsubscribed, or the app was removed: forget this browser.
        if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) await client.models.PushSub.delete({ id: sub.id })
        else console.error('push send', err)
      }),
    ),
  )
}
