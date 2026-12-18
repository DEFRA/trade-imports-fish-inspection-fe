# Security

This document covers the HTTP security controls applied to every response and request, and how authentication is protected.

## Security headers

Set in `routes.security` in [server.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/server.js):

- `Strict-Transport-Security`: max age one year, `includeSubDomains`, no `preload`.
- `X-XSS-Protection` enabled, `X-Content-Type-Options: nosniff`, and `X-Frame-Options` enabled.

## Content Security Policy

[content-security-policy.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/content-security-policy.js) configures `blankie`:

- `defaultSrc`, `imgSrc`, `mediaSrc`, `fontSrc`, `styleSrc` and `manifestSrc` are `'self'`, with `data:` where listed.
- `formAction` is `'self'` plus the origin of the Defra ID well-known URL (`defraId.wellKnownUrl`). Browsers apply `form-action` to the redirects that follow a form submit, so the sign-out form can be redirected to Defra ID.
- `scriptSrc` allows `'self'`, one inline script hash, and Google Tag Manager and Google Analytics hosts.
- `connectSrc` allows `'self'`, `wss`, `data:`, and Google analytics hosts.
- `frameSrc` allows `https://www.googletagmanager.com`.
- `objectSrc` is `'none'` and `frameAncestors` is `'none'`.
- `generateNonces` is `true`, so nonces are generated per request.

Changes to inline scripts or Google hosts require updating this policy.

## Authentication

See [routes](routes.md#authentication) for the flow and [configuration](configuration.md#authentication) for the settings.

- Routes are protected by default and public routes opt out with `auth: false`.
- The browser holds only the auth session cookie (`auth.cookieName`, encrypted with `session.cookie.password`, `SameSite=Strict`, `Secure` when `session.cookie.secure` is true). The profile and the Defra ID tokens are kept server-side in the `auth-sessions` cache.
- On sign-in, `verifyToken` checks the token's signature against the signing key whose `kid` matches the token, from the discovery document's `jwks_uri`, and checks the audience (`defraId.clientId`), issuer and expiry. A token whose `kid` is not published is rejected. The profile is only cached after verification succeeds.
- The Bell login cookie uses `SameSite=Lax` so it survives the redirect back from Defra ID. Bell validates the OAuth `state` on the callback.
- Sign-out sends a separate generated `state`, stored in the Yar session and checked on `/auth/sign-out-oidc`. A mismatch throws.
- `/auth/sign-out` is a `POST` route protected by crumb. The `GET /auth/sign-out-oidc` callback is not covered by crumb and checks the returned `state` when present.
- An expired access token is refreshed with the stored refresh token when `defraId.refreshTokens` is `true`. The new access token is verified and the profile and scope are rebuilt from it, so roles removed from the token stop granting access. If the refresh or verification fails, the failure is logged and the session is treated as invalid.
- The `redirect` query parameter is saved in the Yar session and checked by `getSafeRedirect`, which accepts only paths starting with a single `/` and rejects `//`, `://`, backslashes and line breaks.

## CSRF protection

[csrf.js](https://github.com/DEFRA/trade-imports-fish-inspection-fe/blob/main/src/server/plugins/csrf.js) registers `@hapi/crumb`:

- Crumb sets a cookie holding the token, and the token is available to templates as `crumb`.
- Forms include the token as a hidden `crumb` field. The client-side consent script sends it in the JSON body.
- POST requests without a matching token are rejected with 403.
- The crumb cookie `Secure` flag follows `session.cookie.secure` (`SESSION_COOKIE_SECURE`, true in production by default).

## Cookie and session security

- The consent cookie uses `SameSite=Lax` and is `Secure` in production.
- The session cookie is `Secure` when `session.cookie.secure` is true (production by default).
- `SESSION_COOKIE_PASSWORD` must be overridden in every deployed environment. The default is a placeholder.

## Redirects

Sign-in redirects use `getSafeRedirect` (see [Authentication](#authentication)). The cookie form's `returnUrl` is accepted when it starts with `/` but not `//`. This prefix check does not guarantee a same-site destination because it does not reject backslashes that browsers can normalize into slashes. See [cookie consent](cookie-consent.md).

## Logging

In production, the logger redacts `req.headers.authorization`, `req.headers.cookie`, and `res.headers` by default. See [configuration](configuration.md).
