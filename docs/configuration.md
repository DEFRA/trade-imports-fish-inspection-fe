# Configuration

All configuration is defined with [convict](https://github.com/mozilla/node-convict) in [src/config/config.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/config/config.js). Values are read from environment variables where an `env` name is listed. The config is validated with `strict` mode at startup, so unknown keys fail fast.

Defaults marked "production" depend on `NODE_ENV === 'production'`.

## Service

| Key                      | Environment variable    | Default                  | Notes                                                                                                                           |
| ------------------------ | ----------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `serviceVersion`         | `SERVICE_VERSION`       | `null`                   | Injected by CDP environments                                                                                                    |
| `host`                   | `HOST`                  | `0.0.0.0`                | Bind address                                                                                                                    |
| `port`                   | `PORT`                  | `3000`                   | Bind port                                                                                                                       |
| `serviceName`            | none                    | `Fish import inspection` | Used in page titles and the header                                                                                              |
| `assetPath`              | `ASSET_PATH`            | `/public`                | Base path for built assets                                                                                                      |
| `staticCacheTimeout`     | `STATIC_CACHE_TIMEOUT`  | one week (ms)            | Cache lifetime for static files                                                                                                 |
| `isSecureContextEnabled` | `ENABLE_SECURE_CONTEXT` | `true` in production     | Enables the secure context plugin                                                                                               |
| `httpProxy`              | `HTTP_PROXY`            | `null`                   | See the proxy section in the [repository README](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/README.md) |

`isProduction`, `isDevelopment`, and `isTest` are derived from `NODE_ENV`.

## Fish backend

`fishApiUrl` (`TRADE_IMPORTS_FISH_BACKEND_URL`) defaults to `http://localhost:8085`. Set it to the backend base URL without a trailing slash. The [inspection dashboard](inspection-dashboard.md#data-and-tabs) appends the consignment paths.

## Authentication

Defra ID (OpenID Connect) settings. See [routes](routes.md#authentication) for how they are used.

| Key                          | Environment variable             | Default                                                                                              | Notes                                                            |
| ---------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `defraId.wellKnownUrl`       | `DEFRA_ID_WELL_KNOWN_URL`        | `http://localhost:3007/idphub/b2c/b2c_1a_cui_cpdev_signupsigninsfi/.well-known/openid-configuration` | OIDC discovery document. The default is the local Defra ID stub. |
| `defraId.clientId`           | `DEFRA_ID_CLIENT_ID`             | `test-client-id`                                                                                     | Also the expected token audience.                                |
| `defraId.clientSecret`       | `DEFRA_ID_CLIENT_SECRET`         | `test-secret`                                                                                        | Placeholder default; override in every deployed environment.     |
| `defraId.serviceId`          | `DEFRA_ID_SERVICE_ID`            | `trade-imports-fish-inspection-frontend`                                                             | Sent as `serviceId` on the authorisation request.                |
| `defraId.policy`             | `DEFRA_ID_POLICY`                | `b2c_1a_cui_cpdev_signupsigninsfi`                                                                   | Sent as `p` on the authorisation request.                        |
| `defraId.redirectUrl`        | `DEFRA_ID_REDIRECT_URL`          | `http://localhost:3000/auth/sign-in-oidc`                                                            | Sign-in callback.                                                |
| `defraId.signOutRedirectUrl` | `DEFRA_ID_SIGN_OUT_REDIRECT_URL` | `http://localhost:3000/auth/sign-out-oidc`                                                           | `post_logout_redirect_uri` on sign-out.                          |
| `defraId.refreshTokens`      | `DEFRA_ID_REFRESH_TOKENS`        | `true`                                                                                               | When `false`, an expired access token ends the session.          |
| `auth.cookieName`            | `AUTH_SESSION_COOKIE_NAME`       | `sid`                                                                                                | Name of the auth session cookie.                                 |

The auth session cookie is encrypted with `session.cookie.password` and follows `session.cookie.secure` for its `Secure` flag (as does the Defra ID Bell cookie). The mock sign-in and `AUTH_MODE` no longer exist.

## Logging

| Key           | Environment variable | Default                                                | Notes                           |
| ------------- | -------------------- | ------------------------------------------------------ | ------------------------------- |
| `log.enabled` | `LOG_ENABLED`        | `true` unless `NODE_ENV=test`                          |                                 |
| `log.level`   | `LOG_LEVEL`          | `info`                                                 | `fatal` to `trace`, or `silent` |
| `log.format`  | `LOG_FORMAT`         | `ecs` in production, otherwise `pino-pretty`           | `ecs` or `pino-pretty`          |
| `log.redact`  | `LOG_REDACT`         | authorization, cookie, and `res.headers` in production | Paths removed from log output   |

See [logging and observability](logging-and-observability.md).

## Sessions and cache

| Key                       | Environment variable      | Default                                            | Notes                                         |
| ------------------------- | ------------------------- | -------------------------------------------------- | --------------------------------------------- |
| `session.cache.engine`    | `SESSION_CACHE_ENGINE`    | `redis` in production, otherwise `memory`          | Allowed values: `redis`, `memory`             |
| `session.cache.name`      | `SESSION_CACHE_NAME`      | `session`                                          | Name of the Hapi cache                        |
| `session.cache.ttl`       | `SESSION_CACHE_TTL`       | four hours (ms)                                    | Server-side session lifetime                  |
| `session.cookie.ttl`      | `SESSION_COOKIE_TTL`      | four hours (ms)                                    | Session cookie lifetime                       |
| `session.cookie.password` | `SESSION_COOKIE_PASSWORD` | `the-password-must-be-at-least-32-characters-long` | Sensitive. Must be overridden per environment |
| `session.cookie.secure`   | `SESSION_COOKIE_SECURE`   | `true` in production                               | Secure flag on the session cookie             |

See [sessions and caching](sessions-and-caching.md).

## Redis

| Key                            | Environment variable        | Default                             | Notes                                    |
| ------------------------------ | --------------------------- | ----------------------------------- | ---------------------------------------- |
| `redis.host`                   | `REDIS_HOST`                | `127.0.0.1`                         |                                          |
| `redis.username`               | `REDIS_USERNAME`            | `''`                                | Credentials are only sent when non-empty |
| `redis.password`               | `REDIS_PASSWORD`            | `''`                                | Sensitive                                |
| `redis.keyPrefix`              | `REDIS_KEY_PREFIX`          | `trade-imports-fish-inspection-fe:` |                                          |
| `redis.useSingleInstanceCache` | `USE_SINGLE_INSTANCE_CACHE` | `true` unless production            | `false` uses a Redis Cluster client      |
| `redis.useTLS`                 | `REDIS_TLS`                 | `true` in production                |                                          |

## Cookies and tracing

| Key                                   | Environment variable     | Default                                   | Notes                           |
| ------------------------------------- | ------------------------ | ----------------------------------------- | ------------------------------- |
| `cookieConsent.name`                  | none                     | `trade-imports-fish-inspection-fe_policy` | Consent cookie name             |
| `cookieConsent.config.ttl`            | none                     | one year (ms)                             |                                 |
| `googleAnalytics.googleTagManagerKey` | `GOOGLE_TAG_MANAGER_KEY` | `''`                                      | Expected format `GTM-XXXXXXXX`  |
| `tracing.header`                      | `TRACING_HEADER`         | `x-cdp-request-id`                        | Header used for request tracing |

## Nunjucks

| Key                | Default (development) | Notes                               |
| ------------------ | --------------------- | ----------------------------------- |
| `nunjucks.watch`   | `true`                | Reload templates on change          |
| `nunjucks.noCache` | `true`                | Recompile templates on every render |

Both default to `false` outside development. See [views and templates](views-and-templates.md).

## Local `.env`

`npm run dev` and `npm run server:watch` read `.env` when present (`--env-file-if-exists=.env`). Do not commit secrets.
