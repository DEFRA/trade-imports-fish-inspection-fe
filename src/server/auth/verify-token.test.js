import { generateKeyPairSync } from 'node:crypto'
import Wreck from '@hapi/wreck'
import Jwt from '@hapi/jwt'

import { config } from '#/config/config.js'
import { verifyToken } from './verify-token.js'
import { getOidcConfig } from './get-oidc-config.js'

vi.mock('./get-oidc-config.js', () => ({
  getOidcConfig: vi.fn(),
  OIDC_DOCUMENT_TIMEOUT_MS: 1000
}))

const ISSUER = 'http://idp/issuer'

const createKeys = () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048
  })

  return {
    jwk: publicKey.export({ format: 'jwk' }),
    privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' })
  }
}

const sign = (privatePem, claims = {}) =>
  Jwt.token.generate(
    {
      aud: config.get('defraId.clientId'),
      iss: ISSUER,
      exp: Math.floor(Date.now() / 1000) + 600,
      ...claims
    },
    { key: privatePem, algorithm: 'RS256' }
  )

describe('#verifyToken', () => {
  let keys

  beforeEach(() => {
    keys = createKeys()
    vi.mocked(getOidcConfig).mockResolvedValue({
      jwks_uri: 'http://idp/jwks',
      issuer: ISSUER
    })
    vi.spyOn(Wreck, 'get').mockResolvedValue({ payload: { keys: [keys.jwk] } })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('accepts a token signed by the published key with the expected audience and issuer', async () => {
    await expect(verifyToken(sign(keys.privatePem))).resolves.toBeUndefined()
    expect(Wreck.get).toHaveBeenCalledWith('http://idp/jwks', {
      json: true,
      timeout: 1000
    })
  })

  test('rejects a token signed by a different key', async () => {
    const other = createKeys()

    await expect(verifyToken(sign(other.privatePem))).rejects.toThrow()
  })

  test('rejects a token for another audience', async () => {
    await expect(verifyToken(sign(keys.privatePem, { aud: 'someone-else' }))).rejects.toThrow()
  })

  test('rejects a token from another issuer', async () => {
    await expect(verifyToken(sign(keys.privatePem, { iss: 'http://evil' }))).rejects.toThrow()
  })

  test('rejects a malformed token', async () => {
    await expect(verifyToken('not-a-jwt')).rejects.toThrow()
  })

  test('propagates failures fetching the signing keys', async () => {
    Wreck.get.mockRejectedValue(new Error('jwks unavailable'))

    await expect(verifyToken(sign(keys.privatePem))).rejects.toThrow('jwks unavailable')
  })
})
