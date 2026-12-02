import { defineFunction } from '@aws-amplify/backend'

// Every write to an online game goes through here: it rolls the dice and runs the same reducer the app uses.
export const farkleApi = defineFunction({
  name: 'farkle-api',
  entry: './handler.ts',
  resourceGroupName: 'data',
  runtime: 22,
  memoryMB: 512,
  timeoutSeconds: 10,
})
