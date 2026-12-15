import { generateKeyPairSync } from 'node:crypto'
import Wreck from '@hapi/wreck'
import Jwt from '@hapi/jwt'
import { verifyToken } from './verify-token.js'
import { getOidcConfig } from './get-oidc-config.js'

vi.mock('@hapi/wreck')
vi.mock('./get-oidc-config.js')

const makeKeys = () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048
  })
  return {
    jwk: publicKey.export({ format: 'jwk' }),
    pem: privateKey.export({ type: 'pkcs1', format: 'pem' })
  }
}

describe('#verifyToken', () => {
  const signing = makeKeys()

  beforeEach(() => {
    getOidcConfig.mockResolvedValue({ jwks_uri: 'https://idp/keys' })
    Wreck.get.mockResolvedValue({ payload: { keys: [signing.jwk] } })
  })

  test('accepts a token signed by the published key', async () => {
    const token = Jwt.token.generate(
      { sub: 'u' },
      { key: signing.pem, algorithm: 'RS256' }
    )
    await expect(verifyToken(token)).resolves.toBeUndefined()
  })

  test('rejects a token signed by a different key', async () => {
    const other = makeKeys()
    const token = Jwt.token.generate(
      { sub: 'u' },
      { key: other.pem, algorithm: 'RS256' }
    )
    await expect(verifyToken(token)).rejects.toThrow()
  })
})
