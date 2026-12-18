import { createHash, randomInt } from 'node:crypto'
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs'
import { Amplify } from 'aws-amplify'
import { generateClient } from 'aws-amplify/data'
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime'
import { env } from '$amplify/env/farkle-api'
import type { Schema } from '../../data/resource'
import { initialState, reducer, type Action, type GameState } from '../../../src/lib/game'

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env)
Amplify.configure(resourceConfig, libraryOptions)
const client = generateClient<Schema>({ authMode: 'iam' })
// A slow queue is no reason to hold up a move.
const sqs = new SQSClient({ requestHandler: { connectionTimeout: 1_000, requestTimeout: 2_000 } })

type Event = Parameters<Schema['move']['functionHandler']>[0]
type Game = Schema['Game']['type']

const TARGETS = [2_500, 5_000, 10_000]
const HANDLE = /^[A-Za-z0-9_]{3,16}$/

const GAME_FIELDS = 'id playerIds handles state status turn version hiddenBy farkle turnAt createdAt updatedAt'

// Through AppSync (not straight to DynamoDB) so subscribed players hear about it, and only if nobody moved first.
const UPDATE_GAME = /* GraphQL */ `
  mutation UpdateGame($input: UpdateGameInput!, $condition: ModelGameConditionInput) {
    updateGame(input: $input, condition: $condition) { ${GAME_FIELDS} }
  }
`

const DELETE_GAME = /* GraphQL */ `
  mutation DeleteGame($input: DeleteGameInput!, $condition: ModelGameConditionInput) {
    deleteGame(input: $input, condition: $condition) { ${GAME_FIELDS} }
  }
`

export const handler = async (event: Event) => {
  const identity = event.identity as { sub?: string; username?: string } | null
  if (!identity?.sub || !identity.username) throw new Error('Sign in to play online')
  const me = `${identity.sub}::${identity.username}`
  const args = event.arguments as Record<string, unknown>

  // Amplify's resolver sends fieldName at the top level of the payload, not under `info` as the types say.
  const field = (event as unknown as { fieldName?: string }).fieldName ?? event.info?.fieldName
  switch (field) {
    case 'claimHandle':
      return claimHandle(me, String(args.handle ?? '').trim())
    case 'newGame':
      return newGame(me, String(args.opponent ?? '').trim(), Number(args.target), Number(args.openingMin))
    case 'move':
      return move(me, String(args.gameId), String(args.action), (args.keep as number[] | null) ?? [], Number(args.version))
    case 'hideGame':
      return hideGame(me, String(args.gameId))
    case 'seen':
      return seen(me)
    case 'savePush':
      return savePush(me, String(args.endpoint ?? ''), String(args.p256dh ?? ''), String(args.auth ?? ''))
    case 'dropPush':
      return dropPush(me, String(args.endpoint ?? ''))
    default:
      throw new Error(`Unknown operation ${field}`)
  }
}

// ---------------------------------------------------------------------------

async function playerOf(userId: string) {
  const { data, errors } = await client.models.Player.listPlayerByUserId({ userId })
  if (errors?.length) throw new Error(errors[0].message)
  return data[0] ?? null
}

async function claimHandle(me: string, handle: string) {
  if (!HANDLE.test(handle)) throw new Error('Use 3–16 letters, numbers or _')
  const mine = await playerOf(me)
  if (mine) return mine
  const { data, errors } = await client.models.Player.create({ handleKey: handle.toLowerCase(), handle, userId: me })
  if (errors?.length) {
    if (errors.some(e => /conditional/i.test(e.message))) throw new Error(`${handle} is taken`)
    throw new Error(errors[0].message)
  }
  return data
}

async function newGame(me: string, opponent: string, target: number, openingMin: number) {
  if (!TARGETS.includes(target) || ![0, 500].includes(openingMin)) throw new Error('Bad house rules')
  const host = await playerOf(me)
  if (!host) throw new Error('Pick a player name first')
  const { data: guest } = await client.models.Player.get({ handleKey: opponent.toLowerCase() })
  if (!guest) throw new Error(`No player called ${opponent}`)
  if (guest.userId === me) throw new Error('You can’t play yourself')

  const players = [host, guest]
  const state = online(
    reducer(initialState, {
      type: 'START',
      seats: players.map(p => ({ name: p.handle, bot: null })),
      settings: { target, openingMin },
    }),
  )
  const { data, errors } = await client.models.Game.create({
    playerIds: players.map(p => p.userId),
    handles: players.map(p => p.handle),
    state: JSON.stringify(state),
    status: 'playing',
    turn: userOf(host.userId),
    turnAt: new Date().toISOString(),
    version: 1,
  })
  if (errors?.length || !data) throw new Error(errors?.[0].message ?? 'Could not start the game')
  return out(data)
}

// AppSync can have a bad hour (Dec 17, 2026): calls that usually take 100 ms took seconds, and some hung for
// a minute. Give a call a few seconds, then ask once more. Repeating is safe: reads change nothing, and a game
// update only lands once, because it is conditional on the version.
const SLOW = 'The table is slow right now. Try again.'
async function patient<T>(f: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const call = f()
    call.catch(() => {}) // if we stop waiting on it, its failure is no one's business
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(SLOW)), 6_000)))
    try {
      return await Promise.race([call, late])
    } catch (e) {
      if (attempt === 2 || (e as Error).message !== SLOW) throw e
    } finally {
      clearTimeout(timer)
    }
  }
}

async function move(me: string, gameId: string, action: string, keep: number[], version: number) {
  const { data: game } = await patient(() => client.models.Game.get({ id: gameId }))
  if (!game) throw new Error('Game not found')
  const seat = game.playerIds.findIndex(id => userOf(id) === userOf(me))
  if (seat < 0) throw new Error('Not your game')
  // Someone moved first (or this phone was asleep): no harm done, hand back the table as it stands.
  if (game.version !== version) return out(game)

  let s = parseState(game)
  let farkle: GameState | null = null
  const myTurn = s.phase === 'playing' && s.current === seat
  const apply = (a: Action) => {
    const next = reducer(s, a)
    if (next === s) throw new Error('That move isn’t allowed right now')
    s = next
  }

  switch (action) {
    case 'roll':
    case 'bank':
      if (!myTurn) throw new Error('Not your turn')
      if (s.turnPhase === 'selecting') s = reducer(s, { type: 'SELECT', ids: keep })
      apply(action === 'roll' ? { type: 'ROLL', values: Array.from({ length: 6 }, () => randomInt(1, 7)) } : { type: 'BANK' })
      // A farkle ends the turn, so pass the dice now. Phones show the farkled roll from `farkle` before moving on.
      if (s.turnPhase === 'farkled') {
        farkle = online(s)
        apply({ type: 'END_TURN' })
      }
      break
    case 'end':
      if (!myTurn) throw new Error('Not your turn')
      apply({ type: 'END_TURN' })
      break
    case 'rematch':
      if (s.phase !== 'over') throw new Error('The game isn’t over')
      apply({ type: 'REMATCH' })
      break
    case 'resign': {
      if (s.phase !== 'playing') throw new Error('The game is already over')
      const winner = seat === 0 ? 1 : 0
      s = { ...s, phase: 'over', winner, event: { seq: s.event.seq + 1, kind: 'win', player: winner, points: 0 } }
      break
    }
    default:
      throw new Error(`Unknown move ${action}`)
  }

  s = online(s)
  const turn = s.phase === 'playing' ? userOf(game.playerIds[s.current]) : null
  const passed = turn !== game.turn
  const now = new Date().toISOString()
  try {
    const res = (await patient(() => client.graphql({
      query: UPDATE_GAME,
      variables: {
        input: {
          id: game.id,
          state: JSON.stringify(s),
          status: s.phase === 'over' ? 'over' : 'playing',
          turn,
          ...(passed && { turnAt: now }),
          farkle: farkle ? JSON.stringify(farkle) : null,
          version: version + 1,
          ...(action === 'rematch' && { hiddenBy: [] }), // back on everyone's list
        },
        condition: { version: { eq: version } },
      },
    }) as Promise<unknown>)) as { data?: { updateGame?: Game } }
    const updated = res.data?.updateGame
    if (!updated) throw new Error('Couldn’t save that move. Try again.')
    // Let the others know when it's on them now, or it's over. Not me: I'm right here.
    const others = game.playerIds.map(userOf).filter(u => u !== userOf(me))
    if (s.phase === 'over' && game.status !== 'over') await notify(others.map(to => ({ gameId: game.id, to, kind: 'over', at: now })))
    else if (passed && turn && turn !== userOf(me)) await notify([{ gameId: game.id, to: turn, kind: 'turn', at: now }])
    return out(updated)
  } catch (e) {
    const errors = (e as { errors?: { errorType?: string; message: string }[] }).errors
    // The other player got in first between our read and write: send back what's there now.
    if (errors?.some(x => /conditional/i.test(`${x.errorType} ${x.message}`))) {
      const { data: fresh } = await patient(() => client.models.Game.get({ id: game.id }))
      if (fresh) return out(fresh)
    }
    throw e
  }
}

// ---------------------------------------------------------------------------
// Push notifications. A move queues a message that farkle-push reads 30 seconds later: if the player still
// hasn't had the game in front of them since (see `seen`), they get a notification.

export interface PushJob {
  gameId: string
  to: string // username
  kind: 'turn' | 'over'
  at: string // when the turn passed or the game ended
}

const PUSH_DELAY_SECONDS = 30

async function notify(jobs: PushJob[]) {
  const url = process.env.PUSH_QUEUE_URL
  if (!url) return
  for (const job of jobs) {
    // A missed push is no reason to fail a move.
    await sqs.send(new SendMessageCommand({ QueueUrl: url, MessageBody: JSON.stringify(job), DelaySeconds: PUSH_DELAY_SECONDS })).catch(e => console.error('push queue', e))
  }
}

async function seen(me: string) {
  const player = await playerOf(me)
  if (!player) return false
  await client.models.Player.update({ handleKey: player.handleKey, seenAt: new Date().toISOString() })
  return true
}

const pushId = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex')

async function savePush(me: string, endpoint: string, p256dh: string, auth: string) {
  if (!/^https:\/\/\S+$/.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth) throw new Error('That browser can’t take notifications')
  const sub = { id: pushId(endpoint), userId: userOf(me), endpoint, p256dh, auth }
  const { data: existing } = await client.models.PushSub.get({ id: sub.id })
  const { errors } = existing ? await client.models.PushSub.update(sub) : await client.models.PushSub.create(sub)
  if (errors?.length) throw new Error(errors[0].message)
  return true
}

async function dropPush(me: string, endpoint: string) {
  const { data: sub } = await client.models.PushSub.get({ id: pushId(endpoint) })
  if (sub && sub.userId === userOf(me)) await client.models.PushSub.delete({ id: sub.id })
  return true
}

async function hideGame(me: string, gameId: string) {
  const { data: game } = await client.models.Game.get({ id: gameId })
  if (!game) return true
  if (!game.playerIds.some(id => userOf(id) === userOf(me))) throw new Error('Not your game')
  if (game.status !== 'over') throw new Error('Finish or resign the game first')
  const hiddenBy = [...new Set([...(game.hiddenBy ?? []).filter((u): u is string => !!u), userOf(me)])]
  // Only while it's still over: a rematch since then puts it back in play.
  const everyone = game.playerIds.every(id => hiddenBy.includes(userOf(id)))
  try {
    await client.graphql({
      query: everyone ? DELETE_GAME : UPDATE_GAME,
      variables: { input: everyone ? { id: gameId } : { id: gameId, hiddenBy }, condition: { status: { eq: 'over' } } },
    })
  } catch (e) {
    const errors = (e as { errors?: { errorType?: string; message: string }[] }).errors
    if (errors?.some(x => /conditional/i.test(`${x.errorType} ${x.message}`))) throw new Error('They just asked for a rematch')
    throw e
  }
  return true
}

// No pass-the-phone screens online: everyone has their own.
const online = (s: GameState): GameState => ({ ...s, handoff: false })

// Owner values are stored as "sub::username", but AppSync hands back only the part after the last "::"
// (the username: a UUID for email sign-ins, google_<id> for Google). Match users on that part.
const userOf = (id: string) => id.split('::').pop() as string

// state and farkle are AWSJSON: hand AppSync objects, or it encodes the JSON string a second time.
const out = (g: Game) => ({ ...g, state: parseState(g), farkle: typeof g.farkle === 'string' ? JSON.parse(g.farkle) : g.farkle })

const parseState = (g: Game): GameState => (typeof g.state === 'string' ? JSON.parse(g.state) : g.state) as GameState
