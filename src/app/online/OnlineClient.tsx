'use client'

import dynamic from 'next/dynamic'

// Amplify and the sign-in redirect only make sense in the browser.
const Online = dynamic(() => import('@/components/Online'), {
  ssr: false,
  loading: () => <p className="grid min-h-dvh place-items-center text-sand">Pulling up a chair…</p>,
})

export default function OnlineClient() {
  return <Online />
}
