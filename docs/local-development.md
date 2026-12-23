# Local development

This document covers the npm scripts, the local Docker Compose stack, and the test and lint tools.

## Requirements

- Node.js 24 or later (`engines` in [package.json](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/package.json)).
- Use `nvm use` with the version in the repository for consistency (see the [repository README](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/README.md)).

## Setup

```bash
npm install
```

`npm run setup:git-hooks` configures Git to use the repository's `.githooks` directory. This is a local Git setting and must be run once per clone.

When the pre-commit hook updates documentation, it runs the Copilot CLI using its normal configuration directory. Authenticate with `copilot login`, or provide `COPILOT_GITHUB_TOKEN`, `GH_TOKEN`, or `GITHUB_TOKEN` in the environment before committing code.

## Running the service

| Script                   | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`            | Runs `nodemon` with `AWS_EMF_ENVIRONMENT=Local`. Its explicit `--watch ./src/server --watch ./src/config --ext js,json` flags override the `watch` and `ext` settings in `nodemon.json`: it restarts for `.js` and `.json` changes in those two directories, not `.cjs` files or other `src` directories. Tests and `src/server/common/test-helpers` are ignored. It uses legacy polling and loads `.env` if present. `nodemon.json` sets `NODE_ENV=development`. |
| `npm run dev:debug`      | Same as `dev`, with the Node inspector paused on start (`--inspect-brk`).                                                                                                                                                                                                                                                                                                                                                                                         |
| `npm run build:frontend` | Builds client assets into `.public` (see [client assets](client-assets.md)).                                                                                                                                                                                                                                                                                                                                                                                      |
| `npm start`              | Runs the production mode entry (`NODE_ENV=production node .`). `prestart` builds assets first.                                                                                                                                                                                                                                                                                                                                                                    |

The server listens on `PORT` (default `3000`). Configuration is described in [configuration](configuration.md).

## Signing in locally

Sign-in uses Defra ID. The configuration defaults point at a local [Defra ID stub](https://github.com/DEFRA/trade-imports-defra-id-stub) on `http://localhost:3007`, so start it before the frontend. To use a hosted stub instead, set `DEFRA_ID_WELL_KNOWN_URL` to its discovery URL. The frontend fetches the discovery document at startup and fails to start if it cannot reach it. See [configuration](configuration.md#authentication) for the settings and [routes](routes.md#authentication) for the flow.

The stub's users sign in with a CRN and a shared password, then choose an organisation. The frontend sends the chosen organisation's ID to the backend, which decides which consignments are returned (see [inspection dashboard](inspection-dashboard.md#data-and-tabs)). Tests do not need the stub: `.vite/setup-files.js` mocks the discovery document.

## Running without Docker

Start the fish backend on `http://localhost:8085` and the [Defra ID stub](#signing-in-locally) on `http://localhost:3007`. Set `TRADE_IMPORTS_FISH_BACKEND_URL` to the fish backend URL, then run the development server:

```bash
export TRADE_IMPORTS_FISH_BACKEND_URL=http://localhost:8085
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The frontend uses `TRADE_IMPORTS_FISH_BACKEND_URL` as the fish backend's base URL; the setting above points it at the backend running locally. To connect to a different backend, set `TRADE_IMPORTS_FISH_BACKEND_URL` to that backend's URL before running `npm run dev`.

## Loading consignments locally

Run the fish backend separately on port 8085 to load the dashboard and consignment pages. When run directly, the fish backend URL defaults to `http://localhost:8085`; Docker Compose defaults to `http://host.docker.internal:8085`. Set `TRADE_IMPORTS_FISH_BACKEND_URL` to configure the [backend URL](configuration.md#fish-backend). The frontend has no built-in seed data, so without a reachable backend the dashboard and consignment pages return an error.

## Local stack with Docker Compose

[compose.yml](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/compose.yml) starts Redis, the Defra ID stub and the frontend:

- `redis` (port 6379): session cache.
- `defra-id-stub` (port 3007): the [Defra ID stub](https://github.com/DEFRA/trade-imports-defra-id-stub) image, with a healthcheck. It sets `WELL_KNOWN_API_HOST_OVERRIDE=http://host.docker.internal:3007`, so the URLs in its discovery document use `host.docker.internal`.
- `frontend` (published on `127.0.0.1:3000`): built from the repository `Dockerfile`. It runs with `NODE_ENV=production`, `REDIS_HOST=redis`, `TRADE_IMPORTS_FISH_BACKEND_URL` (from the host environment, defaulting to `http://host.docker.internal:8085`), `DEFRA_ID_WELL_KNOWN_URL=http://host.docker.internal:3007/idphub/b2c/b2c_1a_cui_cpdev_signupsigninsfi/.well-known/openid-configuration`, `LOG_FORMAT=pino-pretty`, `SESSION_COOKIE_SECURE=false`, `USE_SINGLE_INSTANCE_CACHE=true`, and `REDIS_TLS=false`.

The frontend waits for the stub to be healthy before starting, because it fetches the discovery document at startup.

```bash
docker compose up --build -d
```

Because the frontend container runs in production mode, it serves prebuilt assets and uses the Redis session cache.

## Tests

- `npm test` runs Vitest with coverage (setting `TZ=UTC`), then runs the Node test runner on `tests/inspection-dashboard-node-test.js`, which covers the dashboard service's search, filter, date validation, link and sort behaviour.
- `npm run test:watch` runs Vitest in watch mode.
- Tests sit next to their source (for example [cookie-policy-manager.test.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/common/helpers/cookie-policy-manager.test.js)). Shared helpers are in [test-helpers/component-helpers.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/test-helpers/component-helpers.js).

## Lint and format

- `npm run lint` runs `lint:js` (ESLint) and `lint:scss` (Stylelint).
- `npm run format` and `npm run format:check` run Prettier on `src` and common config files.
- `npm run security-audit` runs `scripts/security-audit.js`, which fails on critical advisories from `npm audit --json`, and also fails if the audit report contains an error. Advisories listed in `ALLOWED_ADVISORIES` in that script are ignored. Currently it ignores the `cross-spawn` advisory GHSA-ghv9-86vm-4v8m until the package is updated, so remove that entry after the update.
- `npm run git:pre-commit-hook` runs audit, format check, lint, and tests together.
