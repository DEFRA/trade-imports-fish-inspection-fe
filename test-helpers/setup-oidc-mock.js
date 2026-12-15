// Server tests call createServer(), which registers the auth plugin and fetches
// the OIDC well-known configuration. Stub it so tests never need an identity provider.
vi.mock('#/server/auth/get-oidc-config.js', () => ({
  getOidcConfig: vi.fn(async () => ({
    authorization_endpoint: 'http://localhost:3007/authorize',
    token_endpoint: 'http://localhost:3007/token',
    end_session_endpoint: 'http://localhost:3007/logout',
    jwks_uri: 'http://localhost:3007/keys'
  }))
}))
