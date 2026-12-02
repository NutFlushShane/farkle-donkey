import { type ClientSchema, a, defineData } from '@aws-amplify/backend'
import { farkleApi } from '../functions/farkle-api/resource'

// Clients only read. Every write goes through farkle-api, which checks turns and rolls the dice.
const schema = a
  .schema({
    // A player name, unique case-insensitively. Anyone signed in can look one up to start a game.
    Player: a
      .model({
        handleKey: a.id().required(), // lowercase handle
        handle: a.string().required(),
        userId: a.string().required(), // Cognito "sub::username", the same form owner rules use
      })
      .identifier(['handleKey'])
      .secondaryIndexes(index => [index('userId')])
      .authorization(allow => [allow.authenticated().to(['read'])]),

    Game: a
      .model({
        playerIds: a.string().array().required(),
        handles: a.string().array().required(),
        state: a.json().required(), // GameState from src/lib/game.ts
        status: a.string().required(), // 'playing' | 'over'
        turn: a.string(), // userId of the player to move, null when over
        version: a.integer().required(),
        hiddenBy: a.string().array(), // usernames of players who removed it from their list (finished games only)
      })
      .authorization(allow => [allow.ownersDefinedIn('playerIds').to(['read'])]),

    claimHandle: a
      .mutation()
      .arguments({ handle: a.string().required() })
      .returns(a.ref('Player'))
      .authorization(allow => [allow.authenticated()])
      .handler(a.handler.function(farkleApi)),

    newGame: a
      .mutation()
      .arguments({ opponent: a.string().required(), target: a.integer().required(), openingMin: a.integer().required() })
      .returns(a.ref('Game'))
      .authorization(allow => [allow.authenticated()])
      .handler(a.handler.function(farkleApi)),

    // action: roll | bank | end | rematch | resign. keep: die ids to keep before a roll or bank.
    move: a
      .mutation()
      .arguments({ gameId: a.id().required(), action: a.string().required(), keep: a.integer().array(), version: a.integer().required() })
      .returns(a.ref('Game'))
      .authorization(allow => [allow.authenticated()])
      .handler(a.handler.function(farkleApi)),

    // Takes a finished game off my list. Once every player has removed it, it is deleted.
    hideGame: a
      .mutation()
      .arguments({ gameId: a.id().required() })
      .returns(a.boolean())
      .authorization(allow => [allow.authenticated()])
      .handler(a.handler.function(farkleApi)),
  })
  .authorization(allow => [allow.resource(farkleApi)])

export type Schema = ClientSchema<typeof schema>

export const data = defineData({
  schema,
  authorizationModes: { defaultAuthorizationMode: 'userPool' },
})
