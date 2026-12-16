import { Duration, Stack, Tags } from 'aws-cdk-lib'
import { Queue } from 'aws-cdk-lib/aws-sqs'
import { SqsEventSource } from 'aws-cdk-lib/aws-lambda-event-sources'
import { defineBackend } from '@aws-amplify/backend'
import { auth } from './auth/resource'
import { data } from './data/resource'
import { farkleApi } from './functions/farkle-api/resource'
import { farklePush } from './functions/farkle-push/resource'

const backend = defineBackend({ auth, data, farkleApi, farklePush })

// "Your turn" pushes wait here (per-message delay) so a player who's already looking doesn't get one.
// In the data stack, with both functions, so nothing depends across stacks.
const push = new Queue(Stack.of(backend.farkleApi.resources.lambda), 'PushQueue', {
  visibilityTimeout: Duration.seconds(60),
  retentionPeriod: Duration.hours(1),
})
push.grantSendMessages(backend.farkleApi.resources.lambda)
backend.farkleApi.addEnvironment('PUSH_QUEUE_URL', push.queueUrl)
backend.farklePush.resources.lambda.addEventSource(new SqsEventSource(push, { batchSize: 10 }))

Tags.of(backend.stack).add('Project', 'farkle-donkey')
