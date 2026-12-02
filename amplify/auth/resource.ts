import { defineAuth, secret } from '@aws-amplify/backend'

// Google, or a one-time code by email. No passwords.
// Google needs the GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET secrets. A sandbox without them:
// FARKLE_GOOGLE=off npx ampx sandbox
const urls = ['http://localhost:3000/online/', 'https://farkle.prosperdonkey.com/online/']
const google = process.env.FARKLE_GOOGLE !== 'off'

export const auth = defineAuth({
  loginWith: {
    email: { otpLogin: true },
    ...(google && {
      externalProviders: {
        google: {
          clientId: secret('GOOGLE_CLIENT_ID'),
          clientSecret: secret('GOOGLE_CLIENT_SECRET'),
          scopes: ['openid', 'email', 'profile'],
          attributeMapping: { email: 'email' },
        },
        callbackUrls: urls,
        logoutUrls: urls,
      },
    }),
  },
})
