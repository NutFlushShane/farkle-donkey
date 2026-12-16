import { defineFunction, secret } from '@aws-amplify/backend'

// Sends "your turn" pushes, 30 seconds after the turn passes, to players who haven't seen it in the app.
// Fed by an SQS delay queue (amplify/backend.ts).
export const farklePush = defineFunction({
  name: 'farkle-push',
  entry: './handler.ts',
  resourceGroupName: 'data',
  runtime: 24,
  memoryMB: 512,
  timeoutSeconds: 30,
  environment: { VAPID_PRIVATE_KEY: secret('VAPID_PRIVATE_KEY') },
})
