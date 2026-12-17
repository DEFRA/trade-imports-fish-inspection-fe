# Sessions and caching

This document covers server-side session storage, the Catbox cache engines, and the Redis client.

## Session plugin

[src/server/plugins/session-cache.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/session-cache.js) registers `@hapi/yar`:

- Sessions that fit within Yar's default `maxCookieSize` are stored in the encrypted cookie. Larger sessions use the Hapi cache named by `session.cache.name` (default `session`), with an expiry of `session.cache.ttl` (default four hours).
- The session cookie is named `session.cache.name`. Its password, lifetime, and `Secure` flag come from `session.cookie.*`.
- `storeBlank` is `false`, so empty sessions are not written.
- `errorOnCacheNotReady` is `true`, so requests fail if the cache is unavailable.
- `clearInvalid` is `true`, so invalid session cookies are removed.

Yar's `maxCookieSize` is left at its default, so session data is not limited to the cookie.

## Flash records

One-time messages from the consignment action form (validation errors with the submitted values, and success banners) are not kept in the Yar session. Two overlapping POSTs would each rewrite their own copy of the cookie-backed session and drop the other's data. [src/server/routes/home/action-flash.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/action-flash.js) instead stores each record as its own entry in the Hapi cache named by `session.cache.name`, with a five minute expiry. The key combines the Yar session id, a per-sign-in scope (removed on sign-out), the consignment reference and a random per-submission token that is passed in the redirect URL. A record is dropped as it is read. See [Inspection dashboard](inspection-dashboard.md#consignment-actions).

The read-and-drop step is guarded per process. With the Redis engine, two instances reading the same token at the same instant could both show it, but no record is lost.

## Authentication sessions

The signed-in user is not kept in the Yar session. On sign-in, the profile (`sessionId`, `crn`, `name`, `organisationId`, `organisationName`, `roles`), the `scope` and the Defra ID `token`, `refreshToken` and `idToken` are written to `server.app.cache`, a segment named `auth-sessions` in the same Hapi cache as the Yar session, with the same `session.cache.ttl`. The auth cookie only carries the `sessionId`, and `validateSession` loads the cached entry on every request. When the access token has expired, the tokens are refreshed, the new token is verified, and the profile and `scope` are rebuilt from it before the entry is rewritten (see [routes](routes.md#authentication)). Sign-out drops the entry.

The Yar session also holds two short-lived auth values: `redirect` (the post-sign-in destination, removed once used) and `state` (the sign-out state, removed when checked).

## Cache engine selection

[src/server/common/helpers/session-cache/cache-engine.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/common/helpers/session-cache/cache-engine.js) picks the engine from `session.cache.engine`:

- `redis` returns a `CatboxRedis` engine using the client from `buildRedisClient()`.
- Any other value returns `CatboxMemory`. When `NODE_ENV=production`, an error is logged because memory storage is for local development only.

The memory engine is not shared between instances and is lost on restart.

## Redis client

[src/server/common/helpers/redis-client.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/common/helpers/redis-client.js) builds the client from the `redis` config:

- Single-instance mode (`redis.useSingleInstanceCache` is `true`) uses `ioredis` `Redis`. Otherwise a `Cluster` client is used with the configured host.
- Port is fixed at `6379` and database at `0`. These are not configurable.
- `username` and `password` are only passed when `username` is non-empty.
- TLS is enabled when `redis.useTLS` is `true`.
- Every key is prefixed with `redis.keyPrefix` (default `trade-imports-fish-inspection-fe:`).
- Connection and error events are written to the logger.

## Local development

The `compose.yml` file runs Redis on port 6379 and the frontend uses it with `USE_SINGLE_INSTANCE_CACHE=true` and `REDIS_TLS=false`. Running `npm run dev` without Redis uses the memory engine by default.
