# Routes

This document lists the HTTP routes the service exposes and how route modules are organised.

## Route table

| Method | Path                                                           | Auth           | Handler                                                                                                                                                  | Response                                                                                                                     |
| ------ | -------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/`                                                            | session        | [home plugin](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/index.js)                                       | Redirect to `/inspections`                                                                                                   |
| GET    | `/inspections`                                                 | session        | [home controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/controller.js)                              | `inspection/dashboard/index` view, redirect to sign-in, or 403                                                               |
| GET    | `/inspection/{reference}`                                      | session        | [home controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/controller.js)                              | `inspection/consignment` view for the user's port, redirect to sign-in, 403, or 404                                          |
| POST   | `/inspection/{reference}/action`                               | session        | [home controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/controller.js)                              | Redirect to `/inspection/{reference}` for both valid and invalid submissions, sign-in, 403, or 404                           |
| GET    | `/inspection/{reference}/history`                              | session        | [home controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/controller.js)                              | `inspection/notification-history` view, redirect to sign-in, 403, or 404                                                     |
| GET    | `/inspection/{reference}/evidence/catch-certificate/{id}`      | session        | [home controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/controller.js)                              | `inspection/evidence` view with generated mock certificate details, redirect to sign-in, 403, or 404                         |
| GET    | `/inspection/{reference}/evidence/catch-certificate/{id}/file` | session        | [home controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/home/controller.js)                              | Sample catch certificate PDF named `<id>.pdf`, redirect to sign-in, 403, or 404                                              |
| GET    | `/account`                                                     | session        | [account controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/account/controller.js)                        | `account/index` view, redirect to sign-in, or 403                                                                            |
| GET    | `/auth/sign-in`                                                | Defra ID       | [auth controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/auth/controller.js)                              | Redirects to Defra ID to sign in, then on to `/`                                                                             |
| GET    | `/auth/sign-in-oidc`                                           | Defra ID (try) | [auth controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/auth/controller.js)                              | Callback: caches the session, sets the session cookie and redirects to the saved destination, or renders `auth/unauthorised` |
| POST   | `/auth/sign-out`                                               | session (try)  | [auth controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/auth/controller.js)                              | Clears the session and redirects to the Defra ID end-session URL (`/` when not signed in)                                    |
| GET    | `/auth/sign-out-oidc`                                          | session (try)  | [auth controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/auth/controller.js)                              | Sign-out callback: checks `state`, clears any session and redirects to `/`                                                   |
| GET    | `/auth/organisation`                                           | Defra ID       | [auth controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/auth/controller.js)                              | Forces Defra ID organisation reselection, then redirects to the saved destination                                            |
| GET    | `/about`                                                       | none           | [about controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/about/controller.js)                            | `about/index` view                                                                                                           |
| GET    | `/health`                                                      | none           | [health controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/health/controller.js)                          | JSON `{ "message": "success" }`, 200                                                                                         |
| GET    | `/cookies`                                                     | none           | [cookies controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/cookies/controller.js)                        | `cookies/policy` view                                                                                                        |
| POST   | `/cookies`                                                     | none           | [cookies controller](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/cookies/controller.js)                        | JSON or redirect, see [cookie consent](cookie-consent.md)                                                                    |
| GET    | `/favicon.ico`                                                 | none           | [serve-static-files.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/serve-static-files.js)                    | 204 No Content (production and test only)                                                                                    |
| GET    | `/public/{param*}`                                             | none           | [serve-static-files.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/serve-static-files.js) or Vite middleware | Built client assets, see [client assets](client-assets.md)                                                                   |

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

Authentication uses Defra ID (OpenID Connect). The flow and its building blocks live in [src/server/auth](https://github.com/DEFRA/trade-imports-fish-inspection-fe/tree/main/src/server/auth) and [plugins/auth.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/auth.js). The `auth-routes` plugin ([routes/auth](https://github.com/DEFRA/trade-imports-fish-inspection-fe/tree/main/src/server/routes/auth)) registers the `/auth/*` routes. See [security](security.md#authentication) for how sessions and tokens are protected and [configuration](configuration.md#authentication) for the settings.

- **Default-protected.** `server.auth.default` uses the `session` cookie strategy with `access.scope` of `CompetentAuthority`. A request without a valid session redirects to `/auth/sign-in?redirect=<original path and query>`. A signed-in user without the `CompetentAuthority` scope gets 403.
- **Public routes opt out** with `auth: false`: `/health`, `/about`, `/cookies` (GET and POST) and the `/{any*}` catch-all.
- **Sign-in.** `/auth/sign-in` runs the Bell `defra-id` strategy, which redirects to Defra ID. `/auth/sign-in-oidc` is the redirect URI. It rejects the sign-in (renders `auth/unauthorised`) when Bell fails, the token has no `organisationId`, or token verification fails. Otherwise it caches the profile, tokens and scope in the server-side `auth-sessions` cache, sets the session cookie, starts the action flash scope and redirects to the saved `redirect` (default `/`).
- **Sign-out.** `/auth/sign-out` is a POST, so the account form includes the `crumb` CSRF token. It drops the cached session, clears the cookie, ends the action flash scope and redirects to the Defra ID end-session endpoint with a generated `state` and the ID token as `id_token_hint` (kept from sign-in, or the latest refresh). Defra ID returns the browser to `/auth/sign-out-oidc`, which validates `state` when present.
- **Redirects.** The `redirect` query parameter is passed through `getSafeRedirect`, so only same-site paths are accepted; anything else becomes `/`.
- **Port.** The signed-in user's Defra ID organisation is mapped to a port by [organisation-port-ids.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/routes/inspection/services/organisation-port-ids.js) (stub organisations for `GRIMSBY` and `DOVER`). An unmapped organisation has no port, so the dashboard is empty and a consignment returns 404. See [inspection dashboard](inspection-dashboard.md).
- **Account.** `/account` (the `account` plugin) renders the signed-in user's name, organisation and roles and a sign-out form.

The last valid dashboard filter query is not stored in the session: it round-trips through the dashboard form's hidden `applied-query` field. The consignment "Back" link uses a `returnUrl` query parameter, not the session (see [Inspection dashboard](inspection-dashboard.md#consignment-detail)).

## Static assets

- Outside production and test, [router.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/router.js) starts Vite in middleware mode and runs it from an `onRequest` extension for paths under `/public/`, so the assets are served before route authentication applies.
- In production or test, `serveStaticFiles` serves `${assetPath}/{param*}` from `.public` with a cache lifetime of `staticCacheTimeout` (default one week).
- The `/favicon.ico` route is registered only in the production or test branch.

## Request logging

The request logger ignores `/public/*`, `/health`, and `/favicon.ico` (see [request-logger.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/request-logger.js)).
