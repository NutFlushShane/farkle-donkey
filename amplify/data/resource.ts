import { type ClientSchema, a, defineData } from '@aws-amplify/backend'
import { farkleApi } from '../functions/farkle-api/resource'
import { farklePush } from '../functions/farkle-push/resource'

// Clients only read. Every write goes through farkle-api, which checks turns and rolls the dice.
const schema = a
  .schema({
    // A player name, unique case-insensitively. Anyone signed in can look one up to start a game.
    Player: a
      .model({
        handleKey: a.id().required(), // lowercase handle
        handle: a.string().required(),
        userId: a.string().required(), // Cognito "sub::username", the same form owner rules use
        seenAt: a.datetime(), // last time an online page was open in front of them: no push needed for turns before this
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
        farkle: a.json(), // the farkled roll that ended the last turn, for showing; the turn has already passed
        turnAt: a.datetime(), // when `turn` last changed hands
      })
      .authorization(allow => [allow.ownersDefinedIn('playerIds').to(['read'])]),

    // A browser's Web Push subscription. Only the functions write these.
    PushSub: a
      .model({
        id: a.id().required(), // sha256 of the endpoint
        userId: a.string().required(), // username (the part after "::")
        endpoint: a.string().required(),
        p256dh: a.string().required(),
        auth: a.string().required(),
      })
      .secondaryIndexes(index => [index('userId')])
      .authorization(allow => [allow.ownerDefinedIn('userId').to(['read'])]), // at most your own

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

    // Push notifications: this browser wants them (savePush) or not any more (dropPush).
    savePush: a
      .mutation()
      .arguments({ endpoint: a.string().required(), p256dh: a.string().required(), auth: a.string().required() })
      .returns(a.boolean())
      .authorization(allow => [allow.authenticated()])
      .handler(a.handler.function(farkleApi)),

    dropPush: a
      .mutation()
      .arguments({ endpoint: a.string().required() })
      .returns(a.boolean())
      .authorization(allow => [allow.authenticated()])
      .handler(a.handler.function(farkleApi)),

    // An online page is open in front of me: turns that reached me before now don't need a push.
    seen: a
      .mutation()
      .returns(a.boolean())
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
  .authorization(allow => [allow.resource(farkleApi), allow.resource(farklePush)])

export type Schema = ClientSchema<typeof schema>

export const data = defineData({
  schema,
  authorizationModes: { defaultAuthorizationMode: 'userPool' },
})
