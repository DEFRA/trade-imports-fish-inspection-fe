# Routes

This document lists the HTTP routes the service exposes and how route modules are organised.

## Route table

| Method | Path                                                           | Auth           | Handler                                                                                                                                                  | Response                                                                                             |
| ------ | -------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| GET    | `/`                                                            | signed-in user | [home plugin](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/index.js)                                       | Redirect to `/inspections`                                                                           |
| GET    | `/inspections`                                                 | signed-in user | [home controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/controller.js)                              | `inspection/dashboard/index` view, redirect to sign-in, or 403                                       |
| GET    | `/inspection/{reference}`                                      | signed-in user | [home controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/controller.js)                              | `inspection/consignment` view for the user's port, redirect to sign-in, 403, or 404                  |
| GET    | `/inspection/{reference}/history`                              | signed-in user | [home controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/controller.js)                              | `inspection/notification-history` view, redirect to sign-in, 403, or 404                             |
| GET    | `/inspection/{reference}/evidence/catch-certificate/{id}`      | signed-in user | [home controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/controller.js)                              | `inspection/evidence` view with generated mock certificate details, redirect to sign-in, 403, or 404 |
| GET    | `/inspection/{reference}/evidence/catch-certificate/{id}/file` | signed-in user | [home controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/controller.js)                              | Sample catch certificate PDF named `<id>.pdf`, redirect to sign-in, 403, or 404                      |
| GET    | `/account`                                                     | signed-in user | [account controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/account/controller.js)                        | `account/index` view, redirect to sign-in, or 403                                                    |
| GET    | `/auth/sign-in`                                                | Defra ID       | [auth controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/auth/controller.js)                              | Starts the Defra ID sign-in, then redirects to `/`                                                   |
| GET    | `/auth/sign-in-oidc`                                           | Defra ID (try) | [auth controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/auth/controller.js)                              | OIDC callback: creates the session and redirects, or renders `auth/unauthorised`                     |
| POST   | `/auth/sign-out`                                               | try            | [auth controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/auth/controller.js)                              | Clears the session and redirects to Defra ID sign-out, or to `/` when not signed in                  |
| GET    | `/auth/sign-out-oidc`                                          | try            | [auth controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/auth/controller.js)                              | Clears any remaining session and redirects to `/`                                                    |
| GET    | `/auth/organisation`                                           | Defra ID       | [auth controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/auth/controller.js)                              | Redirects to the saved redirect path, or `/`                                                         |
| GET    | `/about`                                                       | signed-in user | [about controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/about/controller.js)                            | `about/index` view                                                                                   |
| GET    | `/health`                                                      | none           | [health controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/health/controller.js)                          | JSON `{ "message": "success" }`, 200                                                                 |
| GET    | `/cookies`                                                     | signed-in user | [cookies controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/cookies/controller.js)                        | `cookies/policy` view                                                                                |
| POST   | `/cookies`                                                     | signed-in user | [cookies controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/cookies/controller.js)                        | JSON or redirect, see [cookie consent](cookie-consent.md)                                            |
| GET    | `/favicon.ico`                                                 | none           | [serve-static-files.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/serve-static-files.js)                    | 204 No Content (production and test only)                                                            |
| GET    | `/public/{param*}`                                             | none           | [serve-static-files.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/serve-static-files.js) or Vite middleware | Built client assets, see [client assets](client-assets.md)                                           |

Route handlers and the `/cookies` routes are wired in [router.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/router.js).

## Route modules

Each feature lives in `src/server/routes/<name>/`:

- `index.js` exports a Hapi plugin that calls `server.route()`. Modules without an `index.js` (such as `cookies`, which exports its plugin from `controller.js`) are registered from their controller instead.
- `controller.js` exports the handler (and any validation options).
- `index.njk` is the view, when the route renders HTML. Views are referenced by path relative to `src/server/routes`, for example `home/index`. The `cookies` module renders `policy.njk`.
- `controller.test.js` holds the Vitest tests.

The `error` module only holds the `index.njk` view used by the error handler. Its `index.js` is empty and registers no routes.

The `about` route is an example page from the CDP template. The `health` route must stay: it is used by the platform.

## Authentication

Authentication is configured in [auth.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/auth.js) and the `auth` routes. Sign-in uses Defra ID through the `defra-id` Bell strategy; later requests use the `session` cookie strategy. The Defra ID settings are listed in [configuration](configuration.md#authentication).

- The default strategy is `session` with the scope `CompetentAuthority`, so every route requires a signed-in user unless it sets `auth: false` (for example `/health`). An anonymous request is redirected to `/auth/sign-in?redirect=<path>`. A signed-in user without the `CompetentAuthority` role gets a 403.
- `/auth/sign-in-oidc` stores the token, ID token and profile in the session cache, sets the session cookie and redirects to the saved redirect path, or `/`. If Defra ID does not authenticate the user, it renders `auth/unauthorised`.
- When the cached access token has expired and `DEFRA_ID_REFRESH_TOKENS` is enabled, the session cookie strategy refreshes the tokens, verifies the new access token and rebuilds the roles, scope and organisation from it, so a change in the user's Defra ID roles takes effect at the next refresh. If the refresh or verification fails, the cached session is dropped and the user is redirected to sign in.
- `POST /auth/sign-out` requires a valid crumb (CSRF token), so it is only reachable from the sign-out form on `/account`. It drops the cached session, clears the cookie and redirects to the Defra ID sign-out URL with the session's ID token as `id_token_hint`. Defra ID then redirects the browser back to `GET /auth/sign-out-oidc`, which checks the `state` value.
- The `home` plugin registers `/` and the dashboard, consignment, notification history and evidence routes. Each handler builds the current user from `request.auth.credentials` (`name`, `organisationName` and a `portId` mapped from `organisationId`) and passes the `portId` to `buildInspectionDashboardViewModel` or `buildInspectionConsignmentViewModel` (see [inspection dashboard](inspection-dashboard.md)). The mock consignment API returns only consignments for that port whose `notificationStatus` is `SUBMITTED` (seeds without a `portId` default to `GRIMSBY`, and seeds without a `notificationStatus` default to `SUBMITTED`).
- The `account` plugin registers `/account`, which shows the CRN, name, organisation ID and organisation name from the session credentials.
- The last valid dashboard filter query is not stored in the session: it round-trips through the dashboard form's hidden `applied-query` field. The consignment "Back" link uses a `returnUrl` query parameter, not the session (see [Inspection dashboard](inspection-dashboard.md#consignment-detail)).

## Static assets

- Outside production and test, [router.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/router.js) starts Vite in middleware mode and mounts it at `/public` through `@defra/hapi-connect`.
- In production or test, `serveStaticFiles` serves `${assetPath}/{param*}` from `.public` with a cache lifetime of `staticCacheTimeout` (default one week).
- The `/favicon.ico` route is registered only in the production or test branch.

## Request logging

The request logger ignores `/public/*`, `/health`, and `/favicon.ico` (see [request-logger.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/request-logger.js)).
