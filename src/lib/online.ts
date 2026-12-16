'use client'

// Online play: sign-in, player names and the game API. The /online page loads this; the home screen
// loads it lazily, and only when someone is signed in, for the your-turn badge.

import { Amplify } from 'aws-amplify'
import { autoSignIn, confirmSignIn, confirmSignUp, getCurrentUser, resendSignUpCode, signIn, signInWithRedirect, signOut, signUp } from 'aws-amplify/auth'
import 'aws-amplify/auth/enable-oauth-listener'
import { generateClient } from 'aws-amplify/data'
import outputs from '../../amplify_outputs.json'
import type { Schema } from '../../amplify/data/resource'
import type { GameState } from './game'

Amplify.configure(outputs)

export const client = generateClient<Schema>()

export type Game = Schema['Game']['type']
export type PlayerName = Schema['Player']['type']
export type MoveAction = 'roll' | 'bank' | 'end' | 'rematch' | 'resign'

// Player.userId holds "sub::username", but AppSync returns Game.playerIds as just the username (the part after
// the last "::": a UUID for email sign-ins, google_<id> for Google), and Game.turn stores the same. Match on it.
const userOf = (id: string) => id.split('::').pop()
export const sameUser = (a: string, b: string) => userOf(a) === userOf(b)

export const parseState = (g: Game): GameState => (typeof g.state === 'string' ? JSON.parse(g.state) : g.state) as GameState

// The same "sub::username" string the backend's owner rules store in Game.playerIds.
export async function currentUserId(): Promise<string | null> {
  try {
    const u = await getCurrentUser()
    return `${u.userId}::${u.username}`
  } catch {
    return null
  }
}

export const signInWithGoogle = () => signInWithRedirect({ provider: 'Google' })
export const signOutEverywhere = () => signOut()

// Email code sign-in. New addresses get an account on the way. Sign-up goes first: the user pool hides
// whether an address exists from sign-in (it answers with a code prompt either way), but not from sign-up.
export async function sendEmailCode(email: string): Promise<'signin' | 'signup'> {
  try {
    await signUp({ username: email, options: { userAttributes: { email }, autoSignIn: { authFlowType: 'USER_AUTH' } } })
    return 'signup'
  } catch (e) {
    if ((e as Error).name !== 'UsernameExistsException') throw e
  }
  try {
    await signIn({ username: email, options: { authFlowType: 'USER_AUTH', preferredChallenge: 'EMAIL_OTP' } })
    return 'signin'
  } catch (e) {
    // Signed up before but never entered the code.
    if ((e as Error).name !== 'UserNotConfirmedException') throw e
    await resendSignUpCode({ username: email })
    return 'signup'
  }
}

export async function confirmEmailCode(email: string, code: string, mode: 'signin' | 'signup') {
  if (mode === 'signin') {
    const { isSignedIn } = await confirmSignIn({ challengeResponse: code })
    if (!isSignedIn) throw new Error('That code didn’t work')
    return
  }
  await confirmSignUp({ username: email, confirmationCode: code })
  await autoSignIn()
}

// ---------------------------------------------------------------------------

function unwrap<T>(res: { data?: T | null; errors?: { message: string }[] }): T {
  if (res.errors?.length) throw new Error(res.errors[0].message)
  if (!res.data) throw new Error('Something went wrong')
  return res.data
}

export async function myPlayerName(userId: string): Promise<PlayerName | null> {
  const res = await client.models.Player.listPlayerByUserId({ userId })
  if (res.errors?.length) throw new Error(res.errors[0].message)
  return res.data[0] ?? null
}

export const claimHandle = async (handle: string) => unwrap(await client.mutations.claimHandle({ handle })) as PlayerName

export const newGame = async (opponent: string, target: number, openingMin: number) =>
  unwrap(await client.mutations.newGame({ opponent, target, openingMin })) as Game

export const sendMove = async (game: Game, action: MoveAction, keep: number[] = []) =>
  unwrap(await client.mutations.move({ gameId: game.id, action, keep, version: game.version })) as Game

export const fetchGame = async (id: string) => (await client.models.Game.get({ id })).data

export const hideGame = async (gameId: string) => unwrap(await client.mutations.hideGame({ gameId }))

export const hiddenFor = (g: Game, me: string) => (g.hiddenBy ?? []).some(u => !!u && sameUser(u, me))
export const myTurn = (g: Game, me: string) => g.status === 'playing' && !!g.turn && sameUser(g.turn, me)

// For the home screen's badge: how many games are waiting on me.
export async function gamesWaiting(): Promise<number> {
  const me = await currentUserId()
  if (!me) return 0
  const { data } = await client.models.Game.list({ filter: { status: { eq: 'playing' } } })
  return data.filter(g => myTurn(g, me)).length
}

// The installed app's icon badge, where the platform has one.
export function setBadge(n: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  void (n ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {})
}

// ---------------------------------------------------------------------------
// Push notifications and "seen": see amplify/functions/farkle-push.

export const savePush = async (s: PushSubscription) => {
  const j = s.toJSON()
  return unwrap(await client.mutations.savePush({ endpoint: s.endpoint, p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' }))
}
export const dropPush = async (endpoint: string) => unwrap(await client.mutations.dropPush({ endpoint }))

// Tells the server an online page is in front of me, so turns that reached me before now don't need a push.
// At most every 15 seconds unless `now` (a turn just reached me on screen).
let lastSeen = 0
export function markSeen(now = false) {
  if (typeof document === 'undefined' || document.visibilityState !== 'visible') return
  if (!now && Date.now() - lastSeen < 15_000) return
  lastSeen = Date.now()
  void client.mutations.seen().catch(() => {})
}
