import { Tags } from 'aws-cdk-lib'
import { defineBackend } from '@aws-amplify/backend'
import { auth } from './auth/resource'
import { data } from './data/resource'
import { farkleApi } from './functions/farkle-api/resource'

const backend = defineBackend({ auth, data, farkleApi })

Tags.of(backend.stack).add('Project', 'farkle-donkey')
