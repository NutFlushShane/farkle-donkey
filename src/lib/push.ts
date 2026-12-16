'use client'

// Turn alerts: Web Push through a service worker (public/sw.js). On iPhone and iPad, only a web app added to the
// Home Screen can have them (iOS 16.4+).

import { dropPush, savePush } from './online'
import { VAPID_PUBLIC_KEY } from './push-key'

export type PushState = 'loading' | 'unsupported' | 'install' | 'denied' | 'off' | 'on'

const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1)
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function registration() {
  return (await navigator.serviceWorker.getRegistration('/')) ?? navigator.serviceWorker.register('/sw.js', { scope: '/' })
}

export async function pushState(): Promise<PushState> {
  if (!supported()) return apple() && !installed() ? 'install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (Notification.permission !== 'granted') return 'off'
  const sub = await (await registration()).pushManager.getSubscription()
  return sub ? 'on' : 'off'
}

const key = () => {
  const b64 = (VAPID_PUBLIC_KEY + '='.repeat((4 - (VAPID_PUBLIC_KEY.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0))
}

// Call from a tap: browsers only ask for permission in response to one.
export async function enablePush(): Promise<PushState> {
  if (!supported()) return pushState()
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  const reg = await registration()
  await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key() }))
  await savePush(sub)
  return 'on'
}

export async function disablePush(): Promise<PushState> {
  const sub = supported() ? await (await registration()).pushManager.getSubscription() : null
  if (sub) {
    await dropPush(sub.endpoint).catch(() => {})
    await sub.unsubscribe()
  }
  return 'off'
}

// On each visit: keep this browser's subscription filed under whoever is signed in now.
export async function refreshPush() {
  if (!supported() || Notification.permission !== 'granted') return
  const sub = await (await registration()).pushManager.getSubscription()
  if (sub) await savePush(sub).catch(() => {})
}
